import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  query, where,
  onSnapshot,
  runTransaction,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  setDoc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  getBytes,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';

const PROJECT_ID = process.env.GCLOUD_PROJECT || process.env.GCLOUD_CLOUD_PROJECT || 'demo-no-project';
const RULES = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const STORAGE_RULES = readFileSync(new URL('../../storage.rules', import.meta.url), 'utf8');
let testEnv;

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.log('# Firestore emulator not running; use firebase emulators:exec --only firestore,storage "npm run test:firestore-rules".');
  process.exit(0);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function field(type, label = type, id = type) {
  return { id, type, label };
}

function template(overrides = {}) {
  return {
    name: 'Wocult Template',
    description: 'Template description',
    canvaUrl: 'https://www.canva.com/design/template/edit',
    previewImageUrl: 'assets/canva-template-1.png',
    enabled: true,
    fields: [
      field('headline', 'Headline', 'headline'),
      field('subtitle', 'Sub-title', 'subtitle'),
      field('bullet', 'Bullet 1', 'bullet1'),
    ],
    ...overrides,
  };
}

function validConfig(overrides = {}) {
  return {
    template1: template({ name: 'Wocult Template 1', previewImageUrl: 'assets/canva-template-1.png' }),
    template2: template({ name: 'Wocult Template 2', previewImageUrl: 'assets/canva-template-2.png' }),
    template3: template({ name: 'Wocult Template 3', previewImageUrl: 'assets/canva-template-3.png' }),
    template4: template({ name: 'Wocult Template 4', previewImageUrl: '' }),
    ...overrides,
  };
}

function dashboardDefaultConfig() {
  return validConfig({
    template1: template({
      name: 'Wocult Template 1',
      previewImageUrl: 'assets/canva-template-1.png',
      fields: [
        field('headline', 'Headline', 'headline'),
        field('subtitle', 'Sub-title', 'subtitle'),
      ],
    }),
    template2: template({
      name: 'Wocult Template 2',
      previewImageUrl: 'assets/canva-template-2.png',
      fields: [
        field('headline', 'Headline', 'headline'),
        field('subtitle', 'Sub-title', 'subtitle'),
      ],
    }),
    template3: template({
      name: 'Wocult Template 3',
      previewImageUrl: 'assets/canva-template-3.png',
      fields: [
        field('headline', 'Headline', 'headline'),
        field('bullet', 'Bullet 1', 'bullet1'),
        field('bullet', 'Bullet 2', 'bullet2'),
        field('bullet', 'Bullet 3', 'bullet3'),
      ],
    }),
    template4: template({
      name: 'Wocult Template 4',
      previewImageUrl: '',
      canvaUrl: 'https://canva.link/z1j5ppsibdvb01l',
      fields: [
        field('headline', 'Headline', 'headline'),
        field('subtitle', 'Sub-title', 'subtitle'),
      ],
    }),
  });
}

function authed(email) {
  return testEnv.authenticatedContext(email.replace(/[^a-z0-9]/gi, '_'), { email, email_verified:true }).firestore();
}

test('Blog Comments staff collection-group query retrieves existing comments across posts', async () => {
  const paths = ['comments/first-post/submissions/legacy', 'comments/second-post/submissions/newer'];
  await testEnv.withSecurityRulesDisabled(async context => {
    for (const path of paths) await setDoc(doc(context.firestore(), path), { comment: path, approved: false });
  });
  for (const email of ['staff@example.test', 'divya.madaan@gmail.com', 'anmadaan@gmail.com']) {
    const snapshot = await assertSucceeds(getDocs(collectionGroup(authed(email), 'submissions')));
    assert.deepEqual(snapshot.docs.map(item => item.ref.path).sort(), paths);
    for (const item of snapshot.docs) assert.deepEqual(item.data(), { comment: item.ref.path, approved: false });
  }
});

test('Blog Comments collection-group query rejects anonymous and non-staff users', async () => {
  for (const db of [testEnv.unauthenticatedContext().firestore(), authed('guest@example.test')]) {
    await assertFails(getDocs(collectionGroup(db, 'submissions')));
  }
});

test('Blog Comments public create preserves current form and historical field aliases', async () => {
  const db = testEnv.unauthenticatedContext().firestore();
  for (const [i, data] of [
    { name: 'Visitor', message: 'Current form', pageUrl: 'https://www.wocult.com/post', createdAt: serverTimestamp() },
    { name: 'Visitor', comment: 'Legacy', submittedAt: '2025-01-01' },
    { name: 'Visitor', text: 'Legacy text', timestamp: 12345 },
    { name: 'Visitor', message: 'Date alias', date: '2025-01-01' },
  ].entries()) await assertSucceeds(setDoc(doc(db, 'comments/post/submissions/' + i), data));
  for (const data of [{}, { name: 'Visitor' }, { name: 42, message: 'bad' }, { name: 'Visitor', message: '' }, { name: 'Visitor', message: 42 }, { name: 'Visitor', message: 'text', pageUrl: 42 }]) {
    await assertFails(setDoc(doc(db, 'comments/post/submissions/malformed'), data));
  }
});

test('Blog Comments direct reads and moderation reject visitors; staff can edit and delete legacy data', async () => {
  const path = 'comments/existing-post/submissions/comment';
  await testEnv.withSecurityRulesDisabled(context => setDoc(doc(context.firestore(), path), { text: 'Historical comment', date: '2020-01-01' }));
  for (const db of [testEnv.unauthenticatedContext().firestore(), authed('guest@example.test')]) {
    await assertFails(getDoc(doc(db, path)));
    await assertFails(getDocs(collection(db, 'comments/existing-post/submissions')));
    await assertFails(updateDoc(doc(db, path), { message: 'tampered' }));
    await assertFails(deleteDoc(doc(db, path)));
  }
  for (const email of ['staff@example.test', 'divya.madaan@gmail.com', 'anmadaan@gmail.com']) {
    const db = authed(email);
    await assertSucceeds(updateDoc(doc(db, path), { name: 'Edited', message: email, updatedAt: serverTimestamp() }));
    assert.equal((await assertSucceeds(getDoc(doc(db, path)))).data().message, email);
  }
  await assertSucceeds(deleteDoc(doc(authed('anmadaan@gmail.com'), path)));
});

function authedVerified(email, uid = '') {
  return testEnv.authenticatedContext(uid || email.replace(/[^a-z0-9]/gi, '_'), {
    email,
    email_verified: true,
  });
}

function authedVerifiedDb(email, uid = '') {
  return authedVerified(email, uid).firestore();
}

function authedVerifiedStorage(email, uid = '') {
  return authedVerified(email, uid).storage();
}

function uploadPodcastBlob(storage, path, blob) {
  return uploadBytes(storageRef(storage, path), blob, { contentType: blob.type || 'audio/webm' });
}

function anon() {
  return testEnv.unauthenticatedContext().firestore();
}

function canvaRef(db) {
  return doc(db, 'editorial_config/canva_templates');
}

function articleRef(db) {
  return doc(db, 'articles/test-document');
}

function otherEditorialRef(db) {
  return doc(db, 'editorial_config/a-different-document');
}

function automationRef(db) {
  return doc(db, 'news_brief_automation/candidate-1');
}

function automationRunRef(db) {
  return doc(db, 'news_brief_automation_runs/run-1');
}

function podcastRef(db, id = 'podcast-1') {
  return doc(db, `podcast_sessions/${id}`);
}

function podcastResponseRef(db, id = 'podcast-1', questionId = 'q1') {
  return doc(db, `podcast_sessions/${id}/responses/${questionId}`);
}

function podcastVersionRef(db, id = 'podcast-1', questionId = 'q1', versionId = 'v1') {
  return doc(db, `podcast_sessions/${id}/responses/${questionId}/versions/${versionId}`);
}

function podcastSession(overrides = {}) {
  return {
    sessionId: 'podcast-1',
    podcastTitle: 'Wocult episode',
    guestName: 'Guest',
    guestEmail: 'guest@example.com',
    normalizedGuestEmail: 'guest@example.com',
    guestUid: '',
    guestIntro: 'Intro',
    questions: [{ id: 'q1', order: 1, question: 'Question?', talkingPoints: '' }],
    questionCount: 1,
    completedQuestionCount: 0,
    status: 'sent',
    createdBy: 'anmadaan@gmail.com',
    createdAt: new Date(),
    updatedAt: new Date(),
    overallFeedback: '',
    ...overrides,
  };
}

async function seed(path, data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), path), data);
  });
}

async function assertAdminWriteDenied(payload) {
  await assertFails(setDoc(canvaRef(authed('anmadaan@gmail.com')), payload));
}

before(async () => {
  assert.match(PROJECT_ID, /^demo-/);
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: RULES },
    storage: { rules: STORAGE_RULES },
  });
});

async function resetRegistry() {
  await testEnv.clearFirestore();
  for (const email of ['staff@example.test','divya.madaan@gmail.com','anmadaan@gmail.com']) {
    await seed('staff_access/'+email, {name:email,email,status:'active',role:email==='anmadaan@gmail.com'?'admin':'staff'});
  }
  if (process.env.STORAGE_EMULATOR_HOST) await testEnv.clearStorage();
}
beforeEach(resetRegistry);

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

test('Canva reads require authentication and allow ordinary users and Admin', async () => {
  await seed('editorial_config/canva_templates', validConfig());
  await assertFails(getDoc(canvaRef(anon())));
  await assertSucceeds(getDoc(canvaRef(authed('ordinary@example.com'))));
  await assertSucceeds(getDoc(canvaRef(authed('anmadaan@gmail.com'))));
});

test('Canva writes are Admin-only and delete is denied for everyone', async () => {
  const payload = validConfig();
  await assertSucceeds(setDoc(canvaRef(authed('anmadaan@gmail.com')), payload));
  await assertSucceeds(updateDoc(canvaRef(authed('anmadaan@gmail.com')), {
    'template1.description': 'Updated description',
  }));
  for (const email of ['staff@example.test', 'divya.madaan@gmail.com', 'ordinary@example.com']) {
    await resetRegistry();
    await assertFails(setDoc(canvaRef(authed(email)), payload));
    await seed('editorial_config/canva_templates', payload);
    await assertFails(updateDoc(canvaRef(authed(email)), {
      'template1.description': 'Denied update',
    }));
  }
  await resetRegistry();
  await assertFails(setDoc(canvaRef(anon()), payload));
  await seed('editorial_config/canva_templates', payload);
  await assertFails(updateDoc(canvaRef(anon()), {
    'template1.description': 'Denied update',
  }));
  await assertFails(deleteDoc(canvaRef(authed('anmadaan@gmail.com'))));
  await assertFails(deleteDoc(canvaRef(authed('staff@example.test'))));
  await assertFails(deleteDoc(canvaRef(anon())));
});

test('Canva shape validation rejects missing or extra top-level template keys', async () => {
  const missing = validConfig();
  delete missing.template1;
  await assertAdminWriteDenied(missing);
  const missing2 = validConfig();
  delete missing2.template2;
  await assertAdminWriteDenied(missing2);
  const missing3 = validConfig();
  delete missing3.template3;
  await assertAdminWriteDenied(missing3);
  const missing4 = validConfig();
  delete missing4.template4;
  await assertAdminWriteDenied(missing4);
  await assertAdminWriteDenied(validConfig({ template5: template() }));
  await assertAdminWriteDenied({ ...validConfig(), extraTopLevel: true });
});

test('Canva template and field property validation rejects unsupported shapes', async () => {
  const missingProperty = validConfig();
  delete missingProperty.template1.name;
  await assertAdminWriteDenied(missingProperty);

  const extraTemplateProperty = validConfig();
  extraTemplateProperty.template1.updatedAt = 'not allowed';
  await assertAdminWriteDenied(extraTemplateProperty);

  const extraFieldProperty = validConfig();
  extraFieldProperty.template1.fields[0].helpText = 'not allowed';
  await assertAdminWriteDenied(extraFieldProperty);

  const unsupportedFieldType = validConfig();
  unsupportedFieldType.template1.fields[0].type = 'deck';
  await assertAdminWriteDenied(unsupportedFieldType);
});

test('Canva field cardinality validation rejects invalid headline, subtitle, bullet and total counts', async () => {
  const zeroHeadline = validConfig();
  zeroHeadline.template1.fields = [field('subtitle', 'Sub-title', 'subtitle')];
  await assertAdminWriteDenied(zeroHeadline);

  const twoHeadlines = validConfig();
  twoHeadlines.template1.fields = [
    field('headline', 'Headline 1', 'headline'),
    field('headline', 'Headline 2', 'headline2'),
  ];
  await assertAdminWriteDenied(twoHeadlines);

  const twoSubtitles = validConfig();
  twoSubtitles.template1.fields = [
    field('headline', 'Headline', 'headline'),
    field('subtitle', 'Sub-title 1', 'subtitle'),
    field('subtitle', 'Sub-title 2', 'subtitle2'),
  ];
  await assertAdminWriteDenied(twoSubtitles);

  const sixBullets = validConfig();
  sixBullets.template1.fields = [
    field('headline', 'Headline', 'headline'),
    ...Array.from({ length: 6 }, (_, index) => field('bullet', `Bullet ${index + 1}`, `bullet${index + 1}`)),
  ];
  await assertAdminWriteDenied(sixBullets);

  const moreThanSeven = validConfig();
  moreThanSeven.template1.fields = [
    field('headline', 'Headline', 'headline'),
    field('subtitle', 'Sub-title', 'subtitle'),
    ...Array.from({ length: 6 }, (_, index) => field('bullet', `Bullet ${index + 1}`, `bullet${index + 1}`)),
  ];
  await assertAdminWriteDenied(moreThanSeven);

  const noFields = validConfig();
  noFields.template1.fields = [];
  await assertAdminWriteDenied(noFields);
});

test('Canva scalar validation rejects non-boolean enabled and non-string text fields', async () => {
  const badEnabled = validConfig();
  badEnabled.template1.enabled = 'true';
  await assertAdminWriteDenied(badEnabled);

  const badName = validConfig();
  badName.template1.name = 123;
  await assertAdminWriteDenied(badName);

  const badDescription = validConfig();
  badDescription.template1.description = 123;
  await assertAdminWriteDenied(badDescription);

  const badLabel = validConfig();
  badLabel.template1.fields[0].label = 123;
  await assertAdminWriteDenied(badLabel);
});

test('Canva URL validation accepts UI-normalized safe URLs and local preview fallbacks', async () => {
  await assertSucceeds(setDoc(canvaRef(authed('anmadaan@gmail.com')), dashboardDefaultConfig()));
  await resetRegistry();

  await assertSucceeds(setDoc(canvaRef(authed('anmadaan@gmail.com')), validConfig({
    template1: template({
      canvaUrl: new URL('HTTPS://www.canva.com/design/template/edit').toString(),
      previewImageUrl: 'assets/canva-template-1.png',
    }),
    template2: template({
      canvaUrl: 'http://canva.link/template',
      previewImageUrl: 'assets/canva-template-2.png',
    }),
    template3: template({
      canvaUrl: 'https://example.com/not-canva-is-allowed',
      previewImageUrl: 'assets/canva-template-3.png',
    }),
    template4: template({
      canvaUrl: 'https://canva.link/z1j5ppsibdvb01l',
      previewImageUrl: '',
    }),
  })));

  await resetRegistry();
  await assertSucceeds(setDoc(canvaRef(authed('anmadaan@gmail.com')), validConfig({
    template1: template({ previewImageUrl: 'https://cdn.example.com/preview.png' }),
  })));
});

test('Canva URL validation rejects unsafe Canva and preview protocols', async () => {
  for (const protocol of ['javascript:', 'data:', 'blob:', 'file:']) {
    const badCanva = validConfig();
    badCanva.template1.canvaUrl = `${protocol}alert(1)`;
    await assertAdminWriteDenied(badCanva);

    const badPreview = validConfig();
    badPreview.template1.previewImageUrl = `${protocol}preview`;
    await assertAdminWriteDenied(badPreview);
  }
});

test('drafts and editorial writes require staff, public brief reads remain', async () => {
  await assertFails(setDoc(articleRef(anon()), { title: 'Public compatibility' }));
  await assertFails(getDoc(articleRef(anon())));

  await assertFails(setDoc(otherEditorialRef(anon()), { value: 'Still public compatibility' }));
  await assertSucceeds(getDoc(otherEditorialRef(anon())));

  await seed('editorial_config/canva_templates', validConfig());
  await assertFails(getDoc(canvaRef(anon())));
  await assertFails(setDoc(canvaRef(anon()), validConfig()));
});

test('news_brief_automation and runs keep existing staff restrictions and write prohibitions', async () => {
  await seed('news_brief_automation/candidate-1', { status: 'needs_editorial_check' });
  await seed('news_brief_automation_runs/run-1', { state: 'complete' });

  await assertSucceeds(getDoc(automationRef(authed('staff@example.test'))));
  await assertSucceeds(updateDoc(automationRef(authed('divya.madaan@gmail.com')), { status: 'held' }));
  await assertFails(getDoc(automationRef(authed('ordinary@example.com'))));
  await assertFails(getDoc(automationRef(anon())));
  await assertFails(setDoc(doc(authed('anmadaan@gmail.com'), 'news_brief_automation/new-candidate'), { status: 'new' }));
  await assertFails(deleteDoc(automationRef(authed('anmadaan@gmail.com'))));

  await assertSucceeds(getDoc(automationRunRef(authed('anmadaan@gmail.com'))));
  await assertFails(getDoc(automationRunRef(authed('ordinary@example.com'))));
  await assertFails(setDoc(automationRunRef(authed('anmadaan@gmail.com')), { state: 'changed' }));
});

test('Podcast Prep sessions are staff-managed and isolated to the verified invited guest', async () => {
  const staff = authedVerifiedDb('anmadaan@gmail.com', 'staff-uid');
  const guest = authedVerifiedDb('guest@example.com', 'guest-uid');
  const otherGuest = authedVerifiedDb('other@example.com', 'other-uid');
  const unverifiedGuest = testEnv.authenticatedContext('guest-uid-unverified', {
    email: 'guest@example.com',
    email_verified: false,
  }).firestore();
  const session = podcastSession();

  await assertSucceeds(setDoc(podcastRef(staff), session));
  await assertSucceeds(getDoc(podcastRef(staff)));
  await assertSucceeds(getDoc(podcastRef(guest)));
  await assertFails(getDoc(podcastRef(otherGuest)));
  await assertFails(getDoc(podcastRef(unverifiedGuest)));

  await assertSucceeds(updateDoc(podcastRef(guest), {
    guestUid: 'guest-uid',
    status: 'opened',
    openedAt: new Date(),
    updatedAt: new Date(),
  }));
  await assertFails(updateDoc(podcastRef(otherGuest), {
    guestUid: 'other-uid',
    status: 'opened',
    openedAt: new Date(),
    updatedAt: new Date(),
  }));

  await assertSucceeds(setDoc(podcastResponseRef(guest), {
    questionId: 'q1',
    questionOrder: 1,
    questionText: 'Question?',
    hasSavedResponse: true,
    latestVersionId: 'v1',
    latestVersionNumber: 1,
    responseUpdatedAt: new Date(),
  }, { merge: true }));
  await assertSucceeds(setDoc(podcastVersionRef(guest), {
    versionNumber: 1,
    storagePath: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm',
    audioMimeType: 'audio/webm',
    duration: 12,
    transcript: '',
    transcriptionStatus: 'not_requested',
    transcriptionError: '',
    transcriptionSource: '',
    createdAt: new Date(),
    createdByUid: 'guest-uid',
  }));
  await assertFails(getDoc(podcastResponseRef(otherGuest)));
  await assertFails(setDoc(podcastVersionRef(otherGuest, 'podcast-1', 'q1', 'v2'), {
    versionNumber: 2,
    storagePath: 'podcast_recordings/podcast-1/other-uid/q1/v2.webm',
    audioMimeType: 'audio/webm',
    duration: 12,
    transcript: '',
    transcriptionStatus: 'not_requested',
    transcriptionError: '',
    transcriptionSource: '',
    createdAt: new Date(),
    createdByUid: 'other-uid',
  }));
});

test('Podcast Prep guest cannot list, mutate staff fields, delete, or overwrite versions', async () => {
  const staff = authedVerifiedDb('anmadaan@gmail.com', 'staff-uid');
  const guest = authedVerifiedDb('guest@example.com', 'guest-uid');
  await seed('podcast_sessions/podcast-1', podcastSession({ guestUid: 'guest-uid', status: 'in_progress' }));
  await seed('podcast_sessions/podcast-1/responses/q1', {
    questionId: 'q1',
    questionOrder: 1,
    questionText: 'Question?',
    hasSavedResponse: true,
    latestVersionId: 'v1',
    latestVersionNumber: 1,
    responseUpdatedAt: new Date(),
    feedback: 'Staff-only feedback',
    feedbackUpdatedAt: new Date(),
  });
  await seed('podcast_sessions/podcast-1/responses/q1/versions/v1', {
    versionNumber: 1,
    storagePath: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm',
    audioMimeType: 'audio/webm',
    duration: 12,
    transcript: '',
    transcriptionStatus: 'not_requested',
    transcriptionError: '',
    transcriptionSource: '',
    createdAt: new Date(),
    createdByUid: 'guest-uid',
  });

  await assertFails(getDocs(collection(guest, 'podcast_sessions')));
  await assertFails(updateDoc(podcastRef(guest), { guestEmail: 'attacker@example.com', updatedAt: new Date() }));
  await assertFails(updateDoc(podcastRef(guest), { normalizedGuestEmail: 'attacker@example.com', updatedAt: new Date() }));
  await assertFails(updateDoc(podcastRef(guest), { questions: [{ id: 'q1', order: 1, question: 'Question?', talkingPoints: 'Guest edit' }], updatedAt: new Date() }));
  await assertFails(updateDoc(podcastRef(guest), { guestUid: 'attacker-uid', updatedAt: new Date() }));
  await assertFails(updateDoc(podcastRef(guest), { status: 'feedback_shared', updatedAt: new Date() }));
  await assertFails(updateDoc(podcastRef(guest), { status: 'ready', readyAt: new Date(), updatedAt: new Date() }));
  await assertFails(deleteDoc(podcastRef(guest)));

  await assertFails(updateDoc(podcastResponseRef(guest), { feedback: 'Guest changed feedback' }));
  await assertFails(updateDoc(podcastResponseRef(guest), {
    questionText: 'Guest changed the saved question snapshot',
    responseUpdatedAt: new Date(),
  }));
  await assertFails(setDoc(podcastResponseRef(guest), {
    questionId: 'q1',
    questionOrder: 1,
    questionText: 'Question?',
    hasSavedResponse: true,
    latestVersionId: 'v2',
    latestVersionNumber: 2,
    responseUpdatedAt: new Date(),
    feedback: 'Guest inserted feedback',
  }, { merge: true }));
  await assertFails(updateDoc(podcastVersionRef(guest), { transcript: 'Guest fake transcript', transcriptionStatus: 'completed' }));
  await assertFails(deleteDoc(podcastVersionRef(guest)));

  await assertSucceeds(updateDoc(podcastResponseRef(staff), {
    feedback: 'Updated by staff',
    feedbackUpdatedAt: new Date(),
  }));
  await assertSucceeds(updateDoc(podcastVersionRef(staff), {
    transcript: 'Transcript by staff/backend',
    transcriptionStatus: 'completed',
    transcriptionSource: 'manual',
    transcriptUpdatedAt: new Date(),
    transcriptUpdatedBy: 'staff-uid',
  }));
  await assertSucceeds(updateDoc(podcastRef(staff), {
    questions: [{ id: 'q1', order: 1, question: 'Question?', talkingPoints: 'Staff talking points' }],
    updatedAt: new Date(),
  }));
});

test('Podcast Prep guest can preserve feedback_shared status during revisions but cannot set it', async () => {
  const guest = authedVerifiedDb('guest@example.com', 'guest-uid');
  await seed('podcast_sessions/podcast-1', podcastSession({ guestUid: 'guest-uid', status: 'feedback_shared' }));
  await assertSucceeds(updateDoc(podcastRef(guest), {
    completedQuestionCount: 1,
    status: 'feedback_shared',
    updatedAt: new Date(),
  }));

  await seed('podcast_sessions/podcast-2', podcastSession({
    sessionId: 'podcast-2',
    guestUid: 'guest-uid',
    status: 'in_progress',
  }));
  await assertFails(updateDoc(podcastRef(guest, 'podcast-2'), {
    status: 'feedback_shared',
    updatedAt: new Date(),
  }));
});

test('Podcast Prep Storage recordings are isolated by verified guest email, UID path and staff access', async (t) => {
  if (!process.env.STORAGE_EMULATOR_HOST) {
    t.skip('Storage emulator not running; run firebase emulators:exec --only firestore,storage.');
    return;
  }
  const sessionId = `podcast-storage-${Date.now()}`;
  const otherSessionId = `podcast-storage-other-${Date.now()}`;
  await seed(`podcast_sessions/${sessionId}`, podcastSession({ sessionId, guestUid: '' }));
  await seed(`podcast_sessions/${otherSessionId}`, podcastSession({
    sessionId: otherSessionId,
    guestEmail: 'other@example.com',
    normalizedGuestEmail: 'other@example.com',
    guestUid: 'other-uid',
  }));

  const otherStorage = authedVerifiedStorage('other@example.com', 'other-uid');
  const wrongEmailStorage = authedVerifiedStorage('wrong@example.com', 'wrong-uid');
  const staffStorage = authedVerifiedStorage('anmadaan@gmail.com', 'staff-uid');
  const anonStorage = testEnv.unauthenticatedContext().storage();
  const audio = new Blob(['audio'], { type: 'audio/webm' });
  const chromeEdgeWebm = new Blob(['webm opus'], { type: 'video/webm;codecs=opus' });
  const chromeEdgeWebmWithCodecList = new Blob(['webm vp8 opus'], { type: 'video/webm; codecs=vp8,opus' });
  const unsafeFile = new Blob(['not audio'], { type: 'text/plain' });
  const unsafeVideoFile = new Blob(['not permitted'], { type: 'video/mp4' });
  const guestPath = `podcast_recordings/${sessionId}/guest-uid/q1/v1.webm`;
  const chromeEdgePath = `podcast_recordings/${sessionId}/guest-uid/q1/v2.webm`;
  const chromeEdgeCodecListPath = `podcast_recordings/${sessionId}/guest-uid/q1/v3.webm`;
  const otherPath = `podcast_recordings/${otherSessionId}/other-uid/q1/v1.webm`;
  const unsafePath = `podcast_recordings/${sessionId}/guest-uid/q1/v4.txt`;
  const unsafeVideoPath = `podcast_recordings/${sessionId}/guest-uid/q1/v5.mp4`;
  const oversizedPath = `podcast_recordings/${sessionId}/guest-uid/q1/v6.webm`;

  await assertSucceeds(updateDoc(podcastRef(authedVerifiedDb('guest@example.com', 'guest-uid'), sessionId), {
    guestUid: 'guest-uid',
    status: 'opened',
    openedAt: new Date(),
    updatedAt: new Date(),
  }));
  await assertSucceeds(getDoc(podcastRef(authedVerifiedDb('guest@example.com', 'guest-uid'), sessionId)));
  const guestStorage = authedVerifiedStorage('guest@example.com', 'guest-uid');
  await assertSucceeds(uploadPodcastBlob(guestStorage, guestPath, audio));
  await assertSucceeds(uploadPodcastBlob(guestStorage, chromeEdgePath, chromeEdgeWebm));
  await assertSucceeds(uploadPodcastBlob(guestStorage, chromeEdgeCodecListPath, chromeEdgeWebmWithCodecList));
  await assertFails(uploadPodcastBlob(guestStorage, unsafePath, unsafeFile));
  await assertFails(uploadPodcastBlob(guestStorage, unsafeVideoPath, unsafeVideoFile));
  await assertFails(uploadPodcastBlob(guestStorage, oversizedPath, new Blob([new Uint8Array((100 * 1024 * 1024) + 1)], { type: 'audio/webm' })));
  await assertFails(uploadPodcastBlob(guestStorage, `podcast_recordings/${sessionId}/other-uid/q1/v2.webm`, audio));
  await assertFails(uploadPodcastBlob(guestStorage, `podcast_recordings/${otherSessionId}/guest-uid/q1/v2.webm`, audio));
  await assertFails(uploadPodcastBlob(wrongEmailStorage, guestPath, audio));
  await assertFails(uploadPodcastBlob(anonStorage, guestPath, audio));

  await testEnv.withSecurityRulesDisabled(async (context) => {
    await uploadBytes(storageRef(context.storage(), otherPath), audio);
  });

  await assertSucceeds(getBytes(storageRef(guestStorage, guestPath)));
  await assertFails(getBytes(storageRef(guestStorage, otherPath)));
  await assertFails(getBytes(storageRef(otherStorage, guestPath)));
  await assertFails(getBytes(storageRef(wrongEmailStorage, guestPath)));
  await assertFails(getBytes(storageRef(anonStorage, guestPath)));
  await assertSucceeds(getBytes(storageRef(staffStorage, guestPath)));
  await assertSucceeds(getBytes(storageRef(staffStorage, otherPath)));
});

test('existing Storage namespaces keep interview and editorial calendar behavior', async (t) => {
  if (!process.env.STORAGE_EMULATOR_HOST) {
    t.skip('Storage emulator not running; run firebase emulators:exec --only firestore,storage.');
    return;
  }
  const guestStorage = authedVerifiedStorage('guest@example.com', 'guest-uid');
  const ordinaryStorage = authedVerifiedStorage('ordinary@example.com', 'ordinary-uid');
  const staffStorage = authedVerifiedStorage('anmadaan@gmail.com', 'staff-uid');
  const anonStorage = testEnv.unauthenticatedContext().storage();
  const image = new Blob(['image'], { type: 'image/png' });
  const audio = new Blob(['audio'], { type: 'audio/webm' });
  const interviewPath = 'interview_recordings/session-1/guest-uid/q1.webm';
  const calendarPath = 'editorial_calendar_images/item-1/image.png';

  await assertSucceeds(uploadBytes(storageRef(guestStorage, interviewPath), audio));
  await assertSucceeds(getBytes(storageRef(ordinaryStorage, interviewPath)));
  await assertFails(uploadBytes(storageRef(anonStorage, 'interview_recordings/session-2/anon/q1.webm'), audio));
  await assertFails(getBytes(storageRef(anonStorage, interviewPath)));

  await assertSucceeds(uploadBytes(storageRef(staffStorage, calendarPath), image));
  await assertSucceeds(getBytes(storageRef(anonStorage, calendarPath)));
  await assertFails(uploadBytes(storageRef(ordinaryStorage, 'editorial_calendar_images/item-2/image.png'), image));
});


async function seedGuestStory(status = 'idea_under_review', extra = {}) {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'articles/guest-status'), {
      sourceType:'guest_writer', writerUid:'guest-writer', status,
      ideaStatus:status === 'idea_under_review' ? 'under_review' : 'approved',
      writingUnlocked:status === 'draft' || status === 'changes_requested',
      ...extra
    });
  });
}

test('Guest Writer approval is staff-only and records exact server status time', async () => {
  await seedGuestStory();
  const writer = authedVerifiedDb('writer@example.test','guest-writer');
  const change = {status:'draft',ideaStatus:'approved',writingUnlocked:true,statusChangedAt:serverTimestamp()};
  await assertFails(updateDoc(doc(writer,'articles/guest-status'), change));
  await assertFails(updateDoc(doc(anon(),'articles/guest-status'), change));
  await assertSucceeds(updateDoc(doc(authed('anmadaan@gmail.com'),'articles/guest-status'), change));
  const saved = (await getDoc(doc(writer,'articles/guest-status'))).data();
  assert.equal(saved.status,'draft');assert.ok(saved.statusChangedAt.toMillis() > 0);
});

test('Guest Writer draft permits writing, preserves date on edits, and submits to review', async () => {
  await seedGuestStory('draft');
  const ref = doc(authedVerifiedDb('writer@example.test','guest-writer'),'articles/guest-status');
  await assertSucceeds(updateDoc(ref,{body:'My story',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref,{statusChangedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref,{status:'under_review',writingUnlocked:false,submittedAt:serverTimestamp(),statusChangedAt:serverTimestamp()}));
  await assertSucceeds(updateDoc(ref,{currentVersion:1}));
  await assertFails(updateDoc(ref,{body:'Overwrite submitted story'}));
});

test('Guest Writer cannot forge approval, timestamp, ownership or published state', async () => {
  await seedGuestStory('draft');
  const ref = doc(authedVerifiedDb('writer@example.test','guest-writer'),'articles/guest-status');
  for (const patch of [{ideaStatus:'approved-again'},{ideaApprovedAt:serverTimestamp()},{writerUid:'another'}, {status:'published',statusChangedAt:serverTimestamp()}, {sourceType:'staff'}]) await assertFails(updateDoc(ref,patch));
  await assertFails(updateDoc(doc(authedVerifiedDb('other@example.test','other'),'articles/guest-status'),{body:'Other writer'}));
  await assertFails(updateDoc(ref,{status:'under_review',writingUnlocked:false,statusChangedAt:new Date(0)}));
});

test('preapproval remains blocked; changes requested remains writable; legacy draft lock can clear', async () => {
  const ref = doc(authedVerifiedDb('writer@example.test','guest-writer'),'articles/guest-status');
  await seedGuestStory();await assertFails(updateDoc(ref,{body:'Not approved'}));
  await seedGuestStory('changes_requested');await assertSucceeds(updateDoc(ref,{body:'Revision',writingUnlocked:true}));
  await seedGuestStory('draft',{locked:true,writingUnlocked:false});await assertSucceeds(updateDoc(ref,{body:'Approved writing',locked:false,writingUnlocked:true}));
});

test('new Guest Writer ideas cannot start with self-approved status', async () => {
  const ref = doc(authedVerifiedDb('writer@example.test','guest-writer'),'articles/new-guest');
  const data = {sourceType:'guest_writer',writerUid:'guest-writer',status:'idea_under_review',ideaStatus:'under_review',writingUnlocked:false,statusChangedAt:serverTimestamp()};
  await assertFails(setDoc(ref,{...data,status:'draft',ideaStatus:'approved',writingUnlocked:true}));
  await assertSucceeds(setDoc(ref,data));
});

test('staff same-status metadata edits preserve status date; unrelated articles and discussions are unchanged', async () => {
  await seedGuestStory('draft');
  const staff=authed('anmadaan@gmail.com');
  await assertSucceeds(updateDoc(doc(staff,'articles/guest-status'),{title:'Corrected title'}));
  await assertFails(updateDoc(doc(staff,'articles/guest-status'),{statusChangedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(doc(staff,'articles/ordinary'),{sourceType:'news',status:'draft'}));
  await assertSucceeds(updateDoc(doc(staff,'articles/ordinary'),{status:'submitted'}));
  await assertSucceeds(setDoc(doc(authedVerifiedDb('writer@example.test','guest-writer'),'articles/guest-status/idea_messages/note'),{message:'Question'}));
});

// Idea board V1 permission matrix, including real listeners in two staff contexts.
const IDEA_A='staff@example.test', IDEA_B='divya.madaan@gmail.com', IDEA_ADMIN='anmadaan@gmail.com';
function ideaIdentity(email){return {createdByUid:email.replace(/[^a-z0-9]/gi,'_'),createdByEmail:email,createdByName:email};}
function ideaPayload(email=IDEA_A){return {...ideaIdentity(email),status:'open',title:'An editorial idea',description:'Discuss the evidence.\nThen consider the angle.',priority:'medium',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};}
function ideaRef(database){return doc(database,'ideas/idea-1');}
test('Idea board allows staff creation/read; creator edits but only existing Admin deletes',async()=>{
 const a=authed(IDEA_A),b=authed(IDEA_B),admin=authed(IDEA_ADMIN);
 await assertSucceeds(setDoc(ideaRef(a),ideaPayload()));
 for(const database of [a,b,admin])await assertSucceeds(getDocs(collection(database,'ideas')));
 await assertSucceeds(updateDoc(ideaRef(a),{title:'Creator edit',priority:'high',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(ideaRef(b),{description:'Not mine',updatedAt:serverTimestamp()}));
 await assertFails(deleteDoc(ideaRef(a)));await assertFails(deleteDoc(ideaRef(b)));
 await assertSucceeds(updateDoc(ideaRef(admin),{description:'Admin edit',updatedAt:serverTimestamp()}));
 const original=(await getDoc(ideaRef(a))).data();assert.equal(original.createdByUid,ideaIdentity(IDEA_A).createdByUid);
 for(const database of [a,admin]){
  for(const patch of [{createdByUid:'other'},{createdByEmail:IDEA_B},{createdByName:'Impersonated'},{createdAt:serverTimestamp()},{status:'done'},{owner:'other'}])await assertFails(updateDoc(ideaRef(database),{...patch,updatedAt:serverTimestamp()}));
 }
 await assertSucceeds(deleteDoc(ideaRef(admin)));
 for(const email of [IDEA_B,IDEA_ADMIN]){await assertSucceeds(setDoc(ideaRef(authed(email)),ideaPayload(email)));await deleteDoc(ideaRef(admin));}
});
test('Idea board rejects guests, unauthenticated access, spoofing and malformed writes',async()=>{
 const a=authed(IDEA_A);await setDoc(ideaRef(a),ideaPayload());
 for(const database of [anon(),authed('writer@example.com'),authed('podcast@example.com'),authed('interview@example.com')]){
  await assertFails(getDoc(ideaRef(database)));await assertFails(getDocs(collection(database,'ideas')));
  await assertFails(setDoc(doc(database,'ideas/forbidden'),ideaPayload()));await assertFails(updateDoc(ideaRef(database),{title:'No',updatedAt:serverTimestamp()}));await assertFails(deleteDoc(ideaRef(database)));
  await assertFails(getDocs(collection(database,'ideas/idea-1/comments')));
  await assertFails(setDoc(doc(database,'ideas/idea-1/comments/c'),{...ideaIdentity(IDEA_A),body:'No',createdAt:serverTimestamp()}));
 }
 for(const patch of [{createdByUid:'other'},{createdByEmail:IDEA_B},{createdByName:'Another person'},{priority:'urgent'},{title:'  '},{description:' \n '},{createdAt:new Date(0)},{updatedAt:new Date(0)},{status:'new'}])await assertFails(setDoc(doc(a,'ideas/invalid'),{...ideaPayload(),...patch}));
 const missing=ideaPayload();delete missing.priority;await assertFails(setDoc(doc(a,'ideas/invalid'),missing));
});
test('Idea comments authenticate authors, forbid edits and enforce Admin-only deletion',async()=>{
 await setDoc(ideaRef(authed(IDEA_A)),ideaPayload());
 for(const email of [IDEA_A,IDEA_B,IDEA_ADMIN]){
  const database=authed(email),ref=doc(database,'ideas/idea-1/comments/'+ideaIdentity(email).createdByUid);
  await assertSucceeds(setDoc(ref,{...ideaIdentity(email),body:'A useful discussion',createdAt:serverTimestamp()}));
  await assertSucceeds(getDoc(ref));await assertFails(updateDoc(ref,{body:'Changed'}));
  if(email!==IDEA_ADMIN)await assertFails(deleteDoc(ref));
 }
 const a=authed(IDEA_A),ref=doc(a,'ideas/idea-1/comments/spoof');
 for(const patch of [{createdByUid:'other'},{createdByEmail:IDEA_B},{createdByName:'Fake'},{body:'  \n '},{createdAt:new Date(0)}])await assertFails(setDoc(ref,{...ideaIdentity(IDEA_A),body:'Test',createdAt:serverTimestamp(),...patch}));
 const admin=authed(IDEA_ADMIN);await assertSucceeds(deleteDoc(ideaRef(admin)));
 await assertFails(setDoc(ref,{...ideaIdentity(IDEA_A),body:'Late comment',createdAt:serverTimestamp()}));
 const leftovers=await getDocs(collection(admin,'ideas/idea-1/comments'));
 for(const row of leftovers.docs)await assertSucceeds(deleteDoc(row.ref));
 assert.equal((await getDocs(collection(admin,'ideas/idea-1/comments'))).size,0);
});
function waitForIdeaSnapshot(ref,predicate){
 return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{stop();reject(new Error('Live Idea board update timed out'));},10000);const stop=onSnapshot(ref,snapshot=>{if(predicate(snapshot)){clearTimeout(timer);stop();resolve(snapshot);}},err=>{clearTimeout(timer);reject(err);});});
}
test('two staff contexts receive new ideas and comments through live Firestore listeners',async()=>{
 const a=authed(IDEA_A),b=authed(IDEA_B);
 const boardB=waitForIdeaSnapshot(collection(b,'ideas'),s=>s.size===1);
 await setDoc(ideaRef(a),ideaPayload());assert.equal((await boardB).docs[0].data().title,'An editorial idea');
 const discussionA=waitForIdeaSnapshot(collection(a,'ideas/idea-1/comments'),s=>s.size===1);
 await setDoc(doc(b,'ideas/idea-1/comments/reply'),{...ideaIdentity(IDEA_B),body:'Staff B replied',createdAt:serverTimestamp()});
 assert.equal((await discussionA).docs[0].data().createdByUid,ideaIdentity(IDEA_B).createdByUid);
});

test('Idea author display names must match authenticated identity, including Admin creation',async()=>{
 const named=testEnv.authenticatedContext('named-staff',{email_verified:true,email:IDEA_A,name:'Staff display name'}).firestore();
 const payload={...ideaPayload(),createdByUid:'named-staff',createdByName:'Staff display name'};
 await assertSucceeds(setDoc(ideaRef(named),payload));
 await assertFails(setDoc(doc(named,'ideas/spoof-name'),{...payload,createdByName:'Someone else'}));
  await assertSucceeds(setDoc(doc(named,'ideas/idea-1/comments/named'),{createdByUid:'named-staff',createdByEmail:IDEA_A,createdByName:'Staff display name',body:'Named author',createdAt:serverTimestamp()}));
});

test('Idea ownership uses UID, required fields are enforced, and colleagues cannot mutate comments',async()=>{
 const a=authed(IDEA_A),b=authed(IDEA_B);
 await assertSucceeds(setDoc(ideaRef(a),ideaPayload()));
 const sameEmailDifferentUid=testEnv.authenticatedContext('different-uid',{email_verified:true,email:IDEA_A}).firestore();
 await assertSucceeds(getDoc(ideaRef(sameEmailDifferentUid)));
 await assertFails(updateDoc(ideaRef(sameEmailDifferentUid),{title:'Same email is not ownership',updatedAt:serverTimestamp()}));
 for(const key of Object.keys(ideaPayload())){
  const payload=ideaPayload();delete payload[key];await assertFails(setDoc(doc(a,'ideas/missing-field'),payload));
 }
 for(const patch of [{title:'x'.repeat(201)},{description:'x'.repeat(10001)},{priority:null},{title:42},{description:[]}])await assertFails(setDoc(doc(a,'ideas/invalid-shape'),{...ideaPayload(),...patch}));
 const comment={...ideaIdentity(IDEA_A),body:'Original comment',createdAt:serverTimestamp()};
 await assertSucceeds(setDoc(doc(a,'ideas/idea-1/comments/original'),comment));
 await assertSucceeds(getDocs(collection(b,'ideas/idea-1/comments')));
 await assertFails(updateDoc(doc(b,'ideas/idea-1/comments/original'),{body:'Changed by colleague'}));
 await assertFails(deleteDoc(doc(b,'ideas/idea-1/comments/original')));
 for(const key of Object.keys(comment)){
  const payload={...comment};delete payload[key];await assertFails(setDoc(doc(a,'ideas/idea-1/comments/missing-field'),payload));
 }
 await assertFails(setDoc(doc(a,'ideas/idea-1/comments/too-long'),{...comment,body:'x'.repeat(4001)}));
});

test('Guest Writer profile approval records exact server time and preserves existing registration/welcome access',async()=>{
 const writer=authedVerifiedDb('writer@example.test','profile-dates'),staff=authed('staff@example.test');
 const path='guest_writers/profile-dates',writerRef=doc(writer,path),staffRef=doc(staff,path);
 await assertSucceeds(setDoc(writerRef,{status:'pending',fullName:'Original profile',createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 const created=(await getDoc(writerRef)).data().createdAt;
 const html=readFileSync(new URL('../../index.html',import.meta.url),'utf8');
 const start=html.indexOf('function updateGuestWriterApplicationStatus('),source=html.slice(start,html.indexOf('\nfunction ',start+1));
 const ref={get:()=>getDoc(staffRef)};
 const context={currentAccessMode:'staff',currentUser:{uid:'staff'},isStaffUser:()=>true,firebase:{firestore:{FieldValue:{serverTimestamp}}},
  db:{collection:name=>{assert.equal(name,'guest_writers');return {doc:()=>ref};},runTransaction:callback=>runTransaction(staff,tx=>callback({get:()=>tx.get(staffRef),update:(_,patch)=>tx.update(staffRef,{...patch})}))},
  _guestWriterApplications:[{id:'profile-dates',status:'pending'}],renderGuestWriterApplications(){},openGuestWriterApplication(){},loadGuestWriterApplications(){},alert(message){throw Error(message);}};
 context.window=context;vm.createContext(context);vm.runInContext(source,context);
 await context.updateGuestWriterApplicationStatus('profile-dates','approved');
 const first=(await assertSucceeds(getDoc(writerRef))).data();
 assert.equal(first.status,'approved');assert(first.approvedAt.isEqual(first.updatedAt));assert(first.createdAt.isEqual(created));assert.equal(first.fullName,'Original profile');
 context._guestWriterApplications[0].status='pending';await context.updateGuestWriterApplicationStatus('profile-dates','approved');
 assert((await getDoc(writerRef)).data().approvedAt.isEqual(first.approvedAt));
 await assertSucceeds(updateDoc(writerRef,{approvalWelcomeSeen:true,approvalWelcomeSeenAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 assert((await getDoc(writerRef)).data().approvedAt.isEqual(first.approvedAt));
 await assertSucceeds(getDocs(collection(staff,'guest_writers')));
});

import { migration, initialUsers, migrationState } from '../../scripts/staff-access-migration.mjs';
import { activeRole, changeAccess, resolveInvitation, activateInvitation } from '../src/newsBriefAutomation.js';

test('atomic migration and live registry enforcement including conflicting Admins', async () => {
  await testEnv.clearFirestore();
  const origin = 'http://'+process.env.FIRESTORE_EMULATOR_HOST;
  const env = {FIREBASE_PROJECT_ID:PROJECT_ID,FIREBASE_ACCESS_TOKEN:'owner'};
  const deps = {fetch:(url,opts)=>fetch(url.replace('https://firestore.googleapis.com',origin),opts)};
  const commit = () => fetch(origin+'/v1/projects/'+PROJECT_ID+'/databases/(default)/documents:commit',{
    method:'POST',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(migration(PROJECT_ID))
  });
  const first = await commit();
  assert.equal(first.ok,true,await first.text());
  assert.equal((await commit()).ok,false);
  const snapshot=await Promise.all(['staff_access','staff_access_audit'].map(async col=>{
    const result=await fetch(origin+'/v1/projects/'+PROJECT_ID+'/databases/(default)/documents/'+col,{headers:{Authorization:'Bearer owner'}});
    return (await result.json()).documents;
  }));
  assert.equal(migrationState(PROJECT_ID,snapshot.flat()),'verified');
  const [a,b,c] = initialUsers.map(([,email])=>({email,uid:email.split('@')[0],email_verified:true}));
  const admin=authed(a.email),staff=authed(b.email),revoked=authed(c.email);
  const registry=collection(admin,'staff_access'), audit=collection(admin,'staff_access_audit');
  assert.equal((await getDocs(registry)).size,3);
  assert.equal((await getDocs(audit)).size,3);
  for (const user of [staff,revoked,anon(),authed('other@example.test')]) {
    await assertFails(getDocs(collection(user,'staff_access')));
    await assertFails(getDoc(doc(user,'staff_access',a.email)));
    await assertFails(getDocs(collection(user,'staff_access_audit')));
  }
  for (const db of [staff,admin,revoked,anon()]) {
    await assertFails(setDoc(doc(db,'staff_access',b.email),{role:'admin'}));
    await assertFails(setDoc(doc(db,'staff_access_audit','fake'),{actorEmail:a.email}));
    await assertFails(deleteDoc(doc(db,'staff_access_audit','legacy_'+a.email)));
  }
  assert.equal((await getDoc(doc(revoked,'staff_access',c.email))).data().status,'revoked');
  await assertFails(getDocs(collection(revoked,'ideas')));
  await assertFails(getDocs(collection(testEnv.authenticatedContext('unverified',{email:a.email,email_verified:false}).firestore(),'ideas')));
  assert.equal(await activeRole(c,env,deps),null);
  for (const path of ['editorial_calendar','editorial_memory','unsent_submissions','articles','guest_writers','notifications']) {
    await assertSucceeds(getDocs(collection(staff,path)));
    await assertFails(getDocs(collection(revoked,path)));
  }
  const storage=authedVerifiedStorage(b.email);
  const file=storageRef(storage,'editorial_calendar_images/registry/image.png');
  const image=new Blob(['image'],{type:'image/png'});
  await assertSucceeds(uploadBytes(file,image));
  const edit=(actor,email,action,role)=>changeAccess(actor,{email,action,role,name:'New user',actorEmail:'forged'},env,deps);
  assert.equal(await edit(a,a.email,'revoke'),403);
  assert.equal(await edit(a,a.email,'role_change','staff'),403);
  assert.equal(await edit(b,c.email,'restore'),403);
  deps.sendMail = async () => {};
  assert.equal(await edit(a,' New@Example.Test ','invite','staff'),200);
  assert.equal(await edit(a,'new@example.test','invite','staff'),409);
  assert.equal(await edit(a,b.email,'revoke'),200);
  await assertFails(getDocs(collection(staff,'ideas')));
  assert.equal(await activeRole(b,env,deps),null);
  await assertFails(uploadBytes(file,image));
  assert.equal(await edit(a,b.email,'restore'),200);
  await assertSucceeds(uploadBytes(file,image));
  await assertSucceeds(getDocs(collection(staff,'ideas')));
  assert.equal(await edit(a,b.email,'role_change','admin'),200);
  assert.equal(await activeRole(b,env,deps),'admin');
  const changes = await Promise.allSettled([edit(a,b.email,'revoke'),edit(b,a.email,'role_change','staff')]);
  assert.equal(changes.filter(r=>r.value===200).length,1);
  const remaining = (await activeRole(a,env,deps))==='admin'?admin:staff;
  assert.equal((await getDocs(collection(remaining,'staff_access'))).docs.filter(d=>d.data().role==='admin'&&d.data().status==='active').length,1);
  const events=(await getDocs(collection(remaining,'staff_access_audit'))).docs.map(d=>d.data());
  assert.equal(events.length,8);
  assert.ok(events.every(e=>e.createdAt && e.actorEmail!=='forged'));
});

test('guest interview key permits answers while list and editorial changes require active staff', async()=>{
  const key='interview_sessions/INT-TEST';
  const staff=authed('staff@example.test'),guest=anon();
  await assertSucceeds(setDoc(doc(staff,key),{status:'sent'}));
  await assertSucceeds(getDoc(doc(guest,key)));
  await assertSucceeds(updateDoc(doc(guest,key),{status:'final',rawAnswers:['Answer'],finalSubmittedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(guest,key),{guestEmail:'other@example.test'}));
  await assertFails(getDocs(collection(guest,'interview_sessions')));
  await assertSucceeds(getDocs(collection(staff,'interview_sessions')));
});

test('Idea status is independent of content, preserves authorship and propagates live',async()=>{
  const creator=ideaRef(authed(IDEA_A)), admin=ideaRef(authed(IDEA_ADMIN));
  const colleague=ideaRef(testEnv.authenticatedContext('colleague',{email:IDEA_B,email_verified:true,name:'Divya'}).firestore());
  function patch(status,email=IDEA_B,uid='colleague',name='Divya'){
    const working=status==='working';
    return {status,statusChangedAt:serverTimestamp(),updatedAt:serverTimestamp(),
      statusChangedByUid:uid,statusChangedByEmail:email,statusChangedByName:name,
      workingByUid:working?uid:deleteField(),workingByEmail:working?email:deleteField(),workingByName:working?name:deleteField()};
  }
  for(const extra of [{status:'closed'},{status:'working'},{workingByName:'fake'},{statusChangedAt:serverTimestamp()}]){
    await assertFails(setDoc(creator,{...ideaPayload(),...extra}));
  }
  await setDoc(creator,ideaPayload());
  assert.equal((await getDoc(creator)).data().status,'open');
  const old=ideaPayload();delete old.status;
  await seed('ideas/idea-1',old);
  await assertSucceeds(updateDoc(creator,{priority:'low',updatedAt:serverTimestamp()}));
  const before=(await getDoc(creator)).data();
  assert.equal(before.status,undefined);
  for(const extra of [{title:'Changed'},{description:'Changed'},{priority:'high'},{createdByUid:'colleague'},
    {createdByEmail:IDEA_B},{createdByName:'Divya'},{createdAt:serverTimestamp()},{other:true},
    {status:'unknown'},{statusChangedAt:new Date(0)},{updatedAt:new Date(0)},
    ...['statusChangedByUid','statusChangedByEmail','statusChangedByName','workingByUid','workingByEmail','workingByName'].map(k=>({[k]:'fake'}))]){
    await assertFails(updateDoc(colleague,{...patch('working'),...extra}));
  }
  const observed=waitForIdeaSnapshot(creator,s=>s.data()?.workingByUid==='colleague');
  await assertSucceeds(updateDoc(colleague,patch('working')));
  const live=(await observed).data();
  assert.equal(live.workingByName,'Divya');assert.equal(live.workingByEmail,IDEA_B);
  assert(live.statusChangedAt.isEqual(live.updatedAt));
  await assertFails(updateDoc(colleague,{...patch('closed'),workingByEmail:IDEA_B}));
  const own=status=>patch(status,IDEA_A,before.createdByUid,IDEA_A);
  await assertSucceeds(updateDoc(creator,own('working')));
  assert.equal((await getDoc(colleague)).data().workingByUid,before.createdByUid);
  await assertSucceeds(updateDoc(creator,{title:'Edited',updatedAt:serverTimestamp()}));
  for(const status of ['open','working','closed','open']){
    await assertSucceeds(updateDoc(colleague,patch(status)));
    const row=(await getDoc(creator)).data();
    assert.equal(row.status,status);
    for(const key of ['workingByUid','workingByName','workingByEmail'])assert.equal(key in row,status==='working');
    for(const key of ['createdByUid','createdByEmail','createdByName'])assert.equal(row[key],before[key]);
    assert(row.createdAt.isEqual(before.createdAt));assert.equal(row.title,'Edited');
  }
  await assertSucceeds(updateDoc(admin,patch('closed',IDEA_ADMIN,ideaIdentity(IDEA_ADMIN).createdByUid,IDEA_ADMIN)));
  await seed('staff_access/'+IDEA_B,{email:IDEA_B,status:'revoked',role:'staff'});
  await assertFails(getDoc(colleague));await assertFails(updateDoc(colleague,patch('open')));
  const outsider=ideaRef(authed('other@example.test'));
  await assertFails(updateDoc(outsider,patch('open','other@example.test','other_example_test','other@example.test')));
});

function todoAssignment(email) {
  return {assignedToEmail:email,assignedToName:email};
}
function newTodo(email=IDEA_A) {
  return {title:'Review copy',description:'',priority:'medium',dueDate:null,status:'open',
    ...todoAssignment(IDEA_B),...ideaIdentity(email),createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
}
function moveTodo(status,email=IDEA_B) {
  const done=status==='done',uid=ideaIdentity(email).createdByUid;
  return {status,statusChangedAt:serverTimestamp(),updatedAt:serverTimestamp(),statusChangedByUid:uid,
    statusChangedByName:email,statusChangedByEmail:email,completedByUid:done?uid:deleteField(),
    completedByName:done?email:deleteField(),completedByEmail:done?email:deleteField(),completedAt:done?serverTimestamp():deleteField()};
}
test('To-do picker only lists active users and assignments are verified, including after revocation',async()=>{
  const a=authed(IDEA_A),b=authed(IDEA_B),admin=authed(IDEA_ADMIN);
  const ref=doc(a,'todos/task');
  const roster=db=>getDocs(query(collection(db,'staff_access'),where('status','==','active')));
  await assertFails(getDocs(collection(a,'staff_access')));
  assert.equal((await roster(a)).size,3);
  await assertSucceeds(setDoc(ref,newTodo()));
  await assertSucceeds(setDoc(doc(admin,'todos/other'),newTodo(IDEA_ADMIN)));
  assert.equal((await getDoc(ref)).data().status,'open');
  await seed('staff_access/'+IDEA_B,{email:IDEA_B,name:IDEA_B,role:'staff',status:'revoked'});
  assert.equal((await roster(a)).size,2);
  assert.equal((await getDoc(ref)).data().assignedToEmail,IDEA_B);
  for(const patch of [{},todoAssignment('unknown@example.test'),{assignedToEmail:[IDEA_A,IDEA_ADMIN]},
    {...todoAssignment(IDEA_A),assignedToName:'Fake'},{...todoAssignment(IDEA_A),secondAssignee:IDEA_ADMIN}]){
    await assertFails(setDoc(doc(a,'todos/bad'),{...newTodo(),...patch}));
  }
  await assertSucceeds(updateDoc(ref,moveTodo('working',IDEA_A)));
  await assertSucceeds(updateDoc(ref,{...todoAssignment(IDEA_ADMIN),updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(ref,{...todoAssignment(IDEA_B),updatedAt:serverTimestamp()}));
  for(const db of [b,anon(),authed('other@example.test'),testEnv.authenticatedContext('unverified',{email:IDEA_A,email_verified:false}).firestore()]){
    await assertFails(roster(db));
    await assertFails(getDoc(doc(db,'todos/task')));
    await assertFails(getDocs(collection(db,'todos')));
    await assertFails(updateDoc(doc(db,'todos/task'),moveTodo('done')));
    await assertFails(getDocs(collection(db,'todos/task/comments')));
    await assertFails(setDoc(doc(db,'todos/task/comments/c'),{...ideaIdentity(IDEA_B),body:'No',createdAt:serverTimestamp()}));
  }
  await assertFails(setDoc(doc(anon(),'todos/other/private/test'),{x:true}));
});
test('To-do ownership, assignment, status and comments are independent and live',async()=>{
  const a=authed(IDEA_A),b=authed(IDEA_B),admin=authed(IDEA_ADMIN);
  const task=db=>doc(db,'todos/task');
  for(const bad of [{title:'  '},{status:'done'},{assignedToEmail:null},{createdByEmail:IDEA_B},{createdAt:new Date(0)},
    {priority:'urgent'},{dueDate:'2026-04-31'},{completedAt:serverTimestamp()},{assignedToUid:'fake'}]){
    await assertFails(setDoc(task(a),{...newTodo(),...bad}));
  }
  const created=waitForIdeaSnapshot(task(b),s=>s.exists());
  await setDoc(task(a),newTodo());await created;
  const content={title:'New title',description:'Details',priority:'high',dueDate:'2026-12-29'};
  await assertSucceeds(updateDoc(task(a),{...content,updatedAt:serverTimestamp()}));
  for(const [key,value] of Object.entries({...newTodo(),createdByUid:'fake'})){
    if(!['title','description','priority','dueDate','createdByUid'].includes(key))continue;
    await assertFails(updateDoc(task(b),{[key]:value,updatedAt:serverTimestamp()}));
    await assertFails(updateDoc(task(b),{...moveTodo('working'),[key]:value}));
  }
  await assertSucceeds(updateDoc(task(admin),{title:'Admin revision',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(task(admin),{createdByEmail:IDEA_ADMIN,updatedAt:serverTimestamp()}));
  const reassigned=waitForIdeaSnapshot(task(a),s=>s.data()?.assignedToEmail===IDEA_A);
  await assertSucceeds(updateDoc(task(b),{...todoAssignment(IDEA_A),updatedAt:serverTimestamp()}));await reassigned;
  for(const bad of [{statusChangedByName:'Fake'},{statusChangedAt:new Date(0)},{completedByUid:'fake'},
    {completedAt:deleteField()},{status:'closed'},{updatedAt:new Date(0)}]){
    await assertFails(updateDoc(task(b),{...moveTodo('done'),...bad}));
  }
  for(const status of ['working','done','working','done','open']){
    const seen=waitForIdeaSnapshot(task(a),s=>s.data()?.status===status);
    await assertSucceeds(updateDoc(task(b),moveTodo(status)));
    const row=(await seen).data();
    assert.equal(row.statusChangedByEmail,IDEA_B);assert(row.statusChangedAt.isEqual(row.updatedAt));
    if(status==='done'){assert.equal(row.completedByEmail,IDEA_B);assert(row.completedAt.isEqual(row.updatedAt));}
    else assert.equal(Object.keys(row).filter(k=>k.startsWith('completed')).length,0);
  }
  const comment=db=>doc(db,'todos/task/comments/c');
  const seen=waitForIdeaSnapshot(comment(a),s=>s.exists());
  const data={...ideaIdentity(IDEA_B),body:'Reviewed',createdAt:serverTimestamp()};
  await assertFails(setDoc(comment(b),{...data,createdByName:'Fake'}));
  await assertSucceeds(setDoc(comment(b),data));await seen;
  await assertFails(updateDoc(comment(a),{body:'Edited'}));await assertFails(deleteDoc(comment(a)));
  await assertFails(deleteDoc(task(a)));await assertFails(deleteDoc(task(b)));
  await assertSucceeds(deleteDoc(task(admin)));await assertSucceeds(deleteDoc(comment(admin)));
  await assertFails(setDoc(comment(b),data));
});

test('invitation lifecycle, stale links, races and atomic activation for both roles', async () => {
  await testEnv.clearFirestore();
  const origin = 'http://'+process.env.FIRESTORE_EMULATOR_HOST;
  const env = {FIREBASE_PROJECT_ID:PROJECT_ID,FIREBASE_ACCESS_TOKEN:'owner'};
  const [a,b] = initialUsers.map(([,email])=>({email,uid:email.split('@')[0],email_verified:true}));
  const admin=authed(a.email);
  await testEnv.withSecurityRulesDisabled(async c=>{
    for(const [user,role] of [[a,'admin'],[b,'staff']]) await setDoc(doc(c.firestore(),'staff_access',user.email),
      {name:role,email:user.email,role,status:'active'});
  });
  let token, mailCount=0;
  const deps = {fetch:(url,opts)=>fetch(url.replace('https://firestore.googleapis.com',origin),opts),
    sendMail: async (_,m)=>{
      mailCount++;
      assert.equal(m.subject,"You're invited to Wocult Intelligence");
      assert.ok(m.html.includes('Create your account') && m.html.includes('7 days'));
      token=m.html.match(/https:\/\/intelligence\.wocult\.com\/\?invite=([a-f0-9]{64})"/)?.[1];
      assert.ok(token);
    }};
  for (const role of ['admin','staff']) {
    const email=role+'-invited@example.test';
    const actor={email,uid:'new-'+role,email_verified:true};
    const edit=(action,as=a)=>changeAccess(as,{action,email,role,name:'New user'},env,deps);
    const read=async()=> (await getDoc(doc(admin,'staff_access',email))).data();
    assert.equal(await edit('invite',b),403);
    assert.equal(await edit('grant'),409);
    assert.equal(await edit('invite'),200);
    const first=token, invited=await read();
    assert.equal(invited.status,'invited');
    assert.ok(invited.invitationLastSentAt && invited.invitedByUid===a.uid);
    assert.ok(Math.abs(invited.inviteExpiresAt.toMillis()-invited.inviteCreatedAt.toMillis()-604800000)<10000);
    assert.ok(!JSON.stringify(invited).includes(first));
    assert.deepEqual(await resolveInvitation(first,env,deps),{email,role,mode:'activation'});
    assert.equal(await activeRole(actor,env,deps),null);
    await assertFails(getDocs(collection(authed(email),'ideas')));
    await assertFails(updateDoc(doc(authed(email),'staff_access',email),{status:'active'}));
    assert.equal(await edit('restore'),409);
    assert.equal(await edit('resend_invitation'),200);
    assert.ok(first!==token);
    assert.equal(await resolveInvitation(first,env,deps),null);
    assert.equal(await activateInvitation(actor,first,env,deps),403);
    await testEnv.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),'staff_access',email),{inviteExpiresAt:new Date(0)}));
    assert.equal(await resolveInvitation(token,env,deps),null);
    assert.equal(await activateInvitation(actor,token,env,deps),403);
    assert.equal(await edit('revoke_invitation'),200);
    assert.equal((await read()).inviteTokenHash,undefined);
    assert.equal(await edit('restore'),409);
    assert.equal(await edit('reinvite'),200);
    const revoked=token;
    assert.equal(await edit('revoke_invitation'),200);
    assert.equal(await activateInvitation(actor,revoked,env,deps),403);
    assert.equal(await resolveInvitation(revoked,env,deps),null);
    assert.equal(await edit('reinvite'),200);
    assert.equal(await activateInvitation({...actor,email_verified:false},token,env,deps),403);
    assert.equal(await activateInvitation(b,token,env,deps),403);
    const both=await Promise.allSettled([1,2].map(()=>activateInvitation(actor,token,env,deps)));
    assert.equal(both.filter(r=>r.value===200).length,1);
    assert.equal(await activeRole(actor,env,deps),role);
    const active=await read();
    assert.ok(active.activatedAt && active.accessGrantedAt && active.activatedByUid===actor.uid && !active.inviteTokenHash);
    assert.equal(await resolveInvitation(token,env,deps),null);
    assert.equal(await edit('resend_invitation'),409);
    assert.equal(await edit('revoke'),200);
    assert.equal(await edit('restore'),200);
    const events=(await getDocs(query(collection(admin,'staff_access_audit'),where('targetEmail','==',email)))).docs.map(d=>d.data());
    assert.equal(events.filter(e=>e.action==='activate' && e.actorUid===actor.uid).length,1);
    assert.ok(!JSON.stringify(events).includes(token));
  }
  assert.equal(mailCount,8);
  const input={name:'Retry',email:'retry@example.test',role:'staff',action:'invite'};
  assert.equal(await changeAccess(a,input,env,{...deps,sendMail:async()=>{throw Error('offline');}}),502);
  assert.equal((await getDoc(doc(admin,'staff_access',input.email))).data().status,'invited');
  assert.equal(await changeAccess(a,{...input,action:'resend_invitation'},env,deps),200);
});

test('legacy setup invitation preserves active access, rejects registered accounts and consumes only the latest link', async () => {
  await testEnv.clearFirestore();
  const origin='http://'+process.env.FIRESTORE_EMULATOR_HOST;
  const env={FIREBASE_PROJECT_ID:PROJECT_ID,FIREBASE_ACCESS_TOKEN:'owner'};
  const owner={email:'owner@example.test',uid:'owner',email_verified:true};
  const staff={email:'existing@example.test',uid:'existing',email_verified:true};
  const email=staff.email;
  const granted=new Date('2026-01-01T00:00:00Z');
  await testEnv.withSecurityRulesDisabled(async ctx=>{
    for(const [user,role] of [[owner,'admin'],[staff,'staff']]) await setDoc(doc(ctx.firestore(),'staff_access',user.email),
      {name:role,role,status:'active',email:user.email,accessGrantedAt:granted});
  });
  const read=async()=> (await getDoc(doc(authed(owner.email),'staff_access',email))).data();
  let account={emailVerified:true}, token, count=0;
  const deps={fetch:(url,opts)=>fetch(url.replace('https://firestore.googleapis.com',origin),opts),
    lookupAccount:async()=>account,sendMail:async(_,m)=>{
      token=m.html.match(/invite=([a-f0-9]{64})/)[1];
      count++;
    }};
  const edit=action=>changeAccess(owner,{email,role:'admin',action},env,deps);
  const send=()=>edit('send_setup_invitation'), resend=()=>edit('resend_setup_invitation');
  assert.equal(await send(),409);
  assert.equal(count,0);
  account=null;
  assert.equal(await send(),200);
  const first=token;
  assert.deepEqual(await resolveInvitation(first,env,deps),{email,role:'staff',mode:'setup'});
  assert.equal(await activeRole(staff,env,deps),'staff');
  assert.equal(await resend(),200);
  assert.equal(await activateInvitation(staff,first,env,deps),403);
  await testEnv.withSecurityRulesDisabled(c=>updateDoc(doc(c.firestore(),'staff_access',email),{inviteExpiresAt:new Date(0)}));
  assert.equal(await resolveInvitation(token,env,deps),null);
  assert.equal(await activateInvitation(staff,token,env,deps),403);
  assert.equal(await resend(),200);
  assert.equal(await edit('revoke_setup_invitation'),200);
  assert.equal(await activateInvitation(staff,token,env,deps),403);
  assert.equal(await activeRole(staff,env,deps),'staff');
  assert.equal(await send(),200);
  assert.equal(await edit('revoke'),200);
  assert.equal(await activateInvitation(staff,token,env,deps),403);
  assert.equal(await activeRole(staff,env,deps),null);
  assert.equal(await edit('restore'),200);
  assert.equal(await send(),200);
  account={emailVerified:false};
  assert.equal(await resend(),200);
  assert.equal(await activateInvitation({...staff,email_verified:false},token,env,deps),403);
  account.emailVerified=true;
  assert.equal(await resend(),409);
  assert.equal(await activateInvitation(staff,token,env,deps),200);
  assert.equal(await activateInvitation(staff,token,env,deps),403);
  account=null;
  assert.equal(await send(),409);
  const row=await read();
  assert.equal(row.role,'staff');
  assert.equal(row.status,'active');
  assert.equal(row.accessGrantedAt.toMillis(),granted.getTime());
  assert.ok(row.onboardingCompletedAt && !row.inviteTokenHash && !row.invitePurpose);
  const events=(await getDocs(collection(authed(owner.email),'staff_access_audit'))).docs.map(d=>d.data());
  assert.equal(events.filter(e=>e.action==='complete_setup' && e.previousStatus==='active' && e.newStatus==='active').length,1);
});

test('the task board is open to active staff only, and unknown collections are closed to everyone', async () => {
  await testEnv.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'tasks/existing'), { title: 'Existing', status: 'todo' });
    await setDoc(doc(context.firestore(), 'members/existing'), { name: 'Existing' });
    await setDoc(doc(context.firestore(), 'anything/else'), { secret: 'value' });
  });
  const staff = authed('staff@example.test');
  const outsiders = [testEnv.unauthenticatedContext().firestore(), authed('guest@example.test')];
  for (const name of ['tasks', 'members']) {
    await assertSucceeds(getDocs(collection(staff, name)));
    await assertSucceeds(setDoc(doc(staff, name, 'new'), { title: 'New' }));
    await assertSucceeds(updateDoc(doc(staff, name, 'new'), { title: 'Changed' }));
    await assertSucceeds(deleteDoc(doc(staff, name, 'new')));
    for (const db of outsiders) {
      await assertFails(getDocs(collection(db, name)));
      await assertFails(getDoc(doc(db, name, 'existing')));
      await assertFails(setDoc(doc(db, name, 'intruder'), { title: 'No' }));
      await assertFails(updateDoc(doc(db, name, 'existing'), { title: 'No' }));
      await assertFails(deleteDoc(doc(db, name, 'existing')));
    }
  }
  for (const db of [staff, ...outsiders]) {
    await assertFails(getDoc(doc(db, 'anything/else')));
    await assertFails(setDoc(doc(db, 'anything/new'), { a: 1 }));
  }
});
