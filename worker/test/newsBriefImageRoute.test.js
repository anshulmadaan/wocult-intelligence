import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const env = {
  WORKER_ADMIN_TOKEN: 'admin-token',
  WEBFLOW_TOKEN: 'webflow-token',
  WEBFLOW_SITE_ID: 'site-1',
  WEBFLOW_NEWS_COLLECTION_ID: 'news-collection',
  FIREBASE_PROJECT_ID: 'wocult-tasks',
  FIREBASE_WEB_API_KEY: 'firebase-web-api-key',
  FIREBASE_ACCESS_TOKEN: 'firebase-access-token',
  UNSPLASH_ACCESS_KEY: 'unsplash-key',
  NEWS_BRIEF_MAX_ITEMS_PER_RUN: '1',
};

function arrayBufferToBase64(buffer) {
  return Buffer.from(new Uint8Array(buffer)).toString('base64');
}

function pemFromPkcs8(buffer) {
  const b64 = arrayBufferToBase64(buffer).replace(/(.{64})/g, '$1\n').trim();
  return `-----BEGIN PRIVATE KEY-----\n${b64}\n-----END PRIVATE KEY-----\n`;
}

async function serviceAccountEnv(overrides = {}) {
  const keyPair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify']
  );
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', keyPair.privateKey);
  return {
    ...env,
    FIREBASE_ACCESS_TOKEN: '',
    FIREBASE_CLIENT_EMAIL: 'image-uploader@wocult-tasks.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: pemFromPkcs8(pkcs8),
    ...overrides,
  };
}

function decodeJwtPayload(assertion) {
  const payload = String(assertion || '').split('.')[1] || '';
  return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
}

function authed(path, init = {}) {
  return new Request('https://worker.test' + path, {
    ...init,
    headers: {
      Authorization: 'Bearer admin-token',
      ...(init.headers || {}),
    },
  });
}

function articleDoc(overrides = {}) {
  const fields = {
    title: { stringValue: 'AI search goes mainstream in India' },
    webflowItemId: { stringValue: 'wf-news-1' },
    contentType: { stringValue: 'news_brief' },
    ...overrides,
  };
  return {
    name: 'projects/wocult-tasks/databases/(default)/documents/articles/article-1',
    fields,
  };
}

function imageForm(overrides = {}) {
  const form = new FormData();
  form.set('firebaseDocId', 'article-1');
  form.set('webflowItemId', 'wf-news-1');
  form.set('filename', 'wocult-ai-search-goes-mainstream-in-india-a7k3.jpg');
  form.set('headline', 'AI search goes mainstream in India');
  form.set('altText', 'AI search goes mainstream in India');
  form.set('imageSource', 'unsplash');
  form.set('imageRequestId', 'article-1:unsplash-1:wocult-ai-search-goes-mainstream-in-india-a7k3.jpg');
  form.set('unsplashMetadata', JSON.stringify({
    unsplashPhotoId: 'unsplash-1',
    unsplashPhotographerName: 'Photographer',
    unsplashPhotographerUrl: 'https://unsplash.com/@photo',
    unsplashAttributionUrl: 'https://unsplash.com/photos/unsplash-1',
    unsplashDownloadLocation: 'https://api.unsplash.com/photos/unsplash-1/download',
  }));
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 1, 2, 3, 0xff, 0xd9]);
  form.set('file', new File([jpeg], 'image.jpg', { type: 'image/jpeg' }));
  Object.entries(overrides).forEach(([key, value]) => form.set(key, value));
  return form;
}

function previewImageForm(overrides = {}) {
  const form = new FormData();
  form.set('templateId', 'template1');
  form.set('file', new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])], 'preview.png', { type: 'image/png' }));
  Object.entries(overrides).forEach(([key, value]) => form.set(key, value));
  return form;
}

function firebaseAuthed(path, init = {}, token = 'firebase-id-token') {
  return new Request('https://worker.test' + path, {
    ...init,
    headers: {
      Authorization: 'Bearer ' + token,
      ...(init.headers || {}),
    },
  });
}

test('valid staff token can search Unsplash without returning the key', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify({
      results: [{
        id: 'photo-1',
        width: 1600,
        height: 900,
        urls: { small: 'https://images.unsplash.com/small.jpg', raw: 'https://images.unsplash.com/raw.jpg?ixid=fixture' },
        user: { name: 'Photographer', links: { html: 'https://unsplash.com/@photo' } },
        links: { html: 'https://unsplash.com/photos/photo-1', download_location: 'https://api.unsplash.com/photos/photo-1/download' },
      }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });

  const res = await worker.fetch(authed('/news-briefs/unsplash-search?q=Indian%20smartphone%20users', { method: 'GET' }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.results[0].unsplashPhotoId, 'photo-1');
  assert.equal(body.results[0].processingUrl, 'https://images.unsplash.com/raw.jpg?ixid=fixture&w=2400&fit=max');
  assert.equal(JSON.stringify(body).includes('unsplash-key'), false);
  assert.match(calls[0].url, /query=Indian\+smartphone\+users/);
  assert.equal(calls[0].options.headers.Authorization, 'Client-ID unsplash-key');
});

test('unauthenticated Unsplash search and image upload are blocked with CORS', async () => {
  const search = await worker.fetch(new Request('https://worker.test/news-briefs/unsplash-search?q=test', { method: 'GET' }), env);
  assert.equal(search.status, 401);
  assert.equal(search.headers.get('Access-Control-Allow-Origin'), '*');

  const upload = await worker.fetch(new Request('https://worker.test/news-briefs/image', { method: 'POST', body: imageForm() }), env);
  assert.equal(upload.status, 401);
  assert.equal(upload.headers.get('Access-Control-Allow-Origin'), '*');
});

test('admin Canva preview upload rejects unauthenticated users', async () => {
  const res = await worker.fetch(new Request('https://worker.test/admin/canva-template-preview-image', {
    method: 'POST',
    body: previewImageForm(),
  }), env);
  const body = await res.json();
  assert.equal(res.status, 401);
  assert.equal(body.error, 'Unauthorized');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
});

test('Podcast Prep transcription rejects unauthenticated requests with CORS', async () => {
  const res = await worker.fetch(new Request('https://worker.test/podcast-prep/transcribe', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), env);
  const body = await res.json();
  assert.equal(res.status, 401);
  assert.equal(body.error, 'Unauthorized');
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
});

test('Podcast Prep transcription validates staff user and records not-configured failure without fake transcript', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'anmadaan@gmail.com', emailVerified: true, localId: 'staff-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        name: 'projects/wocult-tasks/databases/(default)/documents/podcast_sessions/podcast-1',
        fields: {
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).endsWith('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1')) {
      return new Response(JSON.stringify({
        name: 'projects/wocult-tasks/databases/(default)/documents/podcast_sessions/podcast-1/responses/q1/versions/v1',
        fields: {
          storagePath: { stringValue: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm' },
          audioMimeType: { stringValue: 'audio/webm' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).includes('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1?updateMask.fieldPaths=')) {
      return new Response(JSON.stringify({ fields: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected fetch: ' + url);
  });

  const res = await worker.fetch(firebaseAuthed('/podcast-prep/transcribe', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), { ...env, OPENAI_API_KEY: '' });
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.error, 'OpenAI transcription is not configured correctly.');
  assert.equal(calls.some((call) => call.url === 'https://api.openai.com/v1/audio/transcriptions'), false);
  assert.equal(calls.filter((call) => call.url.includes('updateMask.fieldPaths=transcriptionStatus')).length >= 2, true);
});

test('Podcast Prep transcription blocks authenticated guest users', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (String(url).endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'other@example.com', emailVerified: true, localId: 'other-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        fields: {
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Forbidden request must not continue: ' + url);
  });
  const res = await worker.fetch(firebaseAuthed('/podcast-prep/transcribe', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), env);
  assert.equal(res.status, 403);
});

test('Podcast Prep transcription downloads trusted storage path and records OpenAI source for staff', async (t) => {
  const calls = [];
  let tokenCalls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const urlText = String(url);
    calls.push({ url: urlText, options });
    if (urlText.endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (urlText.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'anmadaan@gmail.com', emailVerified: true, localId: 'staff-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText === 'https://oauth2.googleapis.com/token') {
      tokenCalls += 1;
      return new Response(JSON.stringify({ access_token: tokenCalls === 1 ? 'firestore-token' : 'storage-read-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        fields: {
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1')) {
      return new Response(JSON.stringify({
        fields: {
          storagePath: { stringValue: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm' },
          audioMimeType: { stringValue: 'audio/webm;codecs=opus' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1?updateMask.fieldPaths=')) {
      return new Response(JSON.stringify({ fields: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('storage.googleapis.com/storage/v1/b/wocult-tasks.firebasestorage.app/o/') && urlText.includes('podcast_recordings%2Fpodcast-1%2Fguest-uid%2Fq1%2Fv1.webm')) {
      assert.equal(options.headers.Authorization, 'Bearer storage-read-token');
      return new Response(new Blob(['audio bytes'], { type: 'audio/webm' }), { status: 200 });
    }
    if (urlText === 'https://api.openai.com/v1/audio/transcriptions') {
      assert.equal(options.headers.Authorization, 'Bearer openai-key');
      assert.equal(options.body.get('model'), 'gpt-4o-mini-transcribe');
      assert.equal(options.body.get('response_format'), 'json');
      const file = options.body.get('file');
      assert.equal(file.name, 'podcast-prep-v1.webm');
      assert.equal(file.type, 'audio/webm');
      assert.equal(await file.text(), 'audio bytes');
      return new Response(JSON.stringify({ text: 'Manual prep transcript from OpenAI.' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected fetch: ' + urlText);
  });

  const res = await worker.fetch(firebaseAuthed('/podcast-prep/transcribe', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1', storagePath: 'podcast_recordings/attacker/path.webm' }),
    headers: { 'Content-Type': 'application/json' },
  }), await serviceAccountEnv({ OPENAI_API_KEY: 'openai-key' }));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.ok, true);
  assert.equal(body.status, 'completed');
  assert.equal(calls.some((call) => call.url.includes('podcast_recordings%2Fattacker%2Fpath.webm')), false);
  assert.equal(calls.findIndex((call) => call.url.includes('storage.googleapis.com/storage/v1/b/wocult-tasks.firebasestorage.app/o/')) < calls.findIndex((call) => call.url === 'https://api.openai.com/v1/audio/transcriptions'), true);
  assert.equal(calls.some((call) => call.url.includes('updateMask.fieldPaths=transcriptionSource')), true);
});

test('Podcast Prep transcription keeps retry path when OpenAI rejects the request', async (t) => {
  const calls = [];
  let tokenCalls = 0;
  const failedPatches = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const urlText = String(url);
    calls.push({ url: urlText, options });
    if (urlText.endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (urlText.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'anmadaan@gmail.com', emailVerified: true, localId: 'staff-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText === 'https://oauth2.googleapis.com/token') {
      tokenCalls += 1;
      return new Response(JSON.stringify({ access_token: tokenCalls === 1 ? 'firestore-token' : 'storage-read-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        fields: {
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1')) {
      return new Response(JSON.stringify({
        fields: {
          storagePath: { stringValue: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm' },
          audioMimeType: { stringValue: 'audio/webm;codecs=opus' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1?updateMask.fieldPaths=')) {
      const body = JSON.parse(options.body);
      if (body.fields?.transcriptionStatus?.stringValue === 'failed') failedPatches.push(body);
      return new Response(JSON.stringify({ fields: {} }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('storage.googleapis.com/storage/v1/b/wocult-tasks.firebasestorage.app/o/')) {
      return new Response(new Blob(['audio bytes'], { type: 'audio/webm;codecs=opus' }), { status: 200, headers: { 'Content-Type': 'audio/webm;codecs=opus' } });
    }
    if (urlText === 'https://api.openai.com/v1/audio/transcriptions') {
      const file = options.body.get('file');
      assert.equal(file.type, 'audio/webm');
      return new Response(JSON.stringify({ error: { message: 'Unsupported audio payload', type: 'invalid_request_error' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error('Unexpected fetch: ' + urlText);
  });

  const res = await worker.fetch(firebaseAuthed('/podcast-prep/transcribe', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), await serviceAccountEnv({ OPENAI_API_KEY: 'openai-key' }));
  const body = await res.json();
  assert.equal(res.status, 502);
  assert.equal(body.error, 'Transcription could not be completed. Please try again.');
  assert.equal(failedPatches.length, 1);
  assert.equal(failedPatches[0].fields.transcriptionStatus.stringValue, 'failed');
  assert.equal(failedPatches[0].fields.transcriptionError.stringValue, 'Transcription could not be completed. Please try again.');
  assert.equal(calls.some((call) => call.url.includes('updateMask.fieldPaths=transcript&')), false);
});

test('Podcast Prep transcription does not overwrite a completed manual transcript', async (t) => {
  const calls = [];
  let unexpected = '';
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const urlText = String(url);
    calls.push({ url: urlText, options });
    if (urlText.endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (urlText.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'anmadaan@gmail.com', emailVerified: true, localId: 'staff-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'firestore-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        fields: {
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1')) {
      return new Response(JSON.stringify({
        fields: {
          storagePath: { stringValue: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm' },
          audioMimeType: { stringValue: 'audio/webm' },
          transcript: { stringValue: 'Human transcript' },
          transcriptionStatus: { stringValue: 'completed' },
          transcriptionSource: { stringValue: 'manual' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    unexpected = urlText;
    throw new Error('Completed transcript must not continue to Storage/OpenAI/write calls: ' + urlText);
  });

  const res = await worker.fetch(firebaseAuthed('/podcast-prep/transcribe', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), await serviceAccountEnv({ OPENAI_API_KEY: 'openai-key' }));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify({ body, unexpected, calls: calls.map((call) => call.url) }));
  assert.equal(body.status, 'completed');
  assert.equal(body.skipped, true);
  assert.equal(calls.some((call) => call.url === 'https://api.openai.com/v1/audio/transcriptions'), false);
  assert.equal(calls.some((call) => call.url.includes('storage.googleapis.com/storage/v1')), false);
  assert.equal(calls.some((call) => call.url.includes('updateMask.fieldPaths=')), false);
});

test('Podcast Prep staff audio download returns trusted recording bytes without public URL or side effects', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const urlText = String(url);
    calls.push({ url: urlText, options });
    if (urlText.endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (urlText.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'anmadaan@gmail.com', emailVerified: true, localId: 'staff-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        fields: {
          podcastTitle: { stringValue: 'Future of Work' },
          guestName: { stringValue: 'Guest Person' },
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
          questions: { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: 'q1' }, order: { integerValue: '1' }, question: { stringValue: 'Question?' } } } }] } },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1/responses/q1/versions/v2')) {
      return new Response(JSON.stringify({
        fields: {
          versionNumber: { integerValue: '2' },
          storagePath: { stringValue: 'podcast_recordings/podcast-1/guest-uid/q1/v2.ogg' },
          audioMimeType: { stringValue: 'audio/ogg' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('updateMask') || urlText.includes('/documents/notifications') || urlText === 'https://api.openai.com/v1/audio/transcriptions') {
      throw new Error('Download must not write Firestore, create notifications or transcribe: ' + urlText);
    }
    if (urlText === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'storage-read-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('firebasestorage.googleapis.com')) {
      throw new Error('Download must use the Cloud Storage JSON media endpoint, not Firebase getDownloadURL surface.');
    }
    if (urlText.includes('storage.googleapis.com/storage/v1/b/wocult-tasks.firebasestorage.app/o/') && urlText.includes('podcast_recordings%2Fpodcast-1%2Fguest-uid%2Fq1%2Fv2.ogg')) {
      assert.equal(options.headers.Authorization, 'Bearer storage-read-token');
      return new Response('audio bytes', { status: 200, headers: { 'Content-Type': 'audio/ogg' } });
    }
    throw new Error('Unexpected fetch: ' + urlText);
  });

  const res = await worker.fetch(firebaseAuthed('/podcast-prep/audio-download', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v2', storagePath: 'podcast_recordings/attacker/path.webm' }),
    headers: { 'Content-Type': 'application/json' },
  }), await serviceAccountEnv());

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'audio/ogg');
  assert.match(res.headers.get('Content-Disposition') || '', /wocult-podcast-prep-future-of-work-guest-person-q01-v2\.ogg/);
  assert.equal(await res.text(), 'audio bytes');
  assert.equal(calls.some((call) => call.url.includes('podcast_recordings%2Fattacker%2Fpath.webm')), false);
  assert.equal(calls.some((call) => call.url === 'https://api.openai.com/v1/audio/transcriptions'), false);
  assert.equal(calls.some((call) => call.url.includes('/documents/notifications')), false);
  assert.equal(calls.some((call) => call.url.includes('updateMask')), false);
});

test('Podcast Prep audio download distinguishes missing objects and backend storage failures', async (t) => {
  const makeFetch = (storageStatus) => async (url, options = {}) => {
    const urlText = String(url);
    if (urlText.endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (urlText.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({
        users: [{ email: 'anmadaan@gmail.com', emailVerified: true, localId: 'staff-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify({
        fields: {
          podcastTitle: { stringValue: 'Future of Work' },
          guestName: { stringValue: 'Guest Person' },
          normalizedGuestEmail: { stringValue: 'guest@example.com' },
          guestUid: { stringValue: 'guest-uid' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.endsWith('/documents/podcast_sessions/podcast-1/responses/q1/versions/v1')) {
      return new Response(JSON.stringify({
        fields: {
          versionNumber: { integerValue: '1' },
          storagePath: { stringValue: 'podcast_recordings/podcast-1/guest-uid/q1/v1.webm' },
          audioMimeType: { stringValue: 'audio/webm' },
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'storage-read-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (urlText.includes('storage.googleapis.com/storage/v1/b/wocult-tasks.firebasestorage.app/o/')) {
      assert.equal(options.headers.Authorization, 'Bearer storage-read-token');
      return new Response(JSON.stringify({ error: { code: storageStatus, message: 'Storage failure' } }), { status: storageStatus, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected fetch: ' + urlText);
  };

  t.mock.method(globalThis, 'fetch', makeFetch(404));
  const missing = await worker.fetch(firebaseAuthed('/podcast-prep/audio-download', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), await serviceAccountEnv());
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, 'Recording not found');

  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', makeFetch(403));
  const denied = await worker.fetch(firebaseAuthed('/podcast-prep/audio-download', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), await serviceAccountEnv());
  assert.equal(denied.status, 502);
  assert.equal((await denied.json()).error, 'Audio download failed');
});

test('Podcast Prep audio download blocks non-staff and wrong guest users', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const urlText = String(url);
    if (urlText.endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (urlText.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const token = JSON.parse(options.body).idToken;
      return new Response(JSON.stringify({
        users: [{
          email: token === 'wrong-token' ? 'wrong@example.com' : 'guest@example.com',
          emailVerified: true,
          localId: token === 'wrong-token' ? 'wrong-uid' : 'guest-uid',
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Non-staff download must stop before Firestore or Storage access: ' + urlText);
  });

  const guest = await worker.fetch(firebaseAuthed('/podcast-prep/audio-download', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }), env);
  assert.equal(guest.status, 403);

  const wrong = await worker.fetch(firebaseAuthed('/podcast-prep/audio-download', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1', questionId: 'q1', versionId: 'v1' }),
    headers: { 'Content-Type': 'application/json' },
  }, 'wrong-token'), env);
  assert.equal(wrong.status, 403);
});

test('Podcast Prep access-check returns wrong-email and unverified states without session data', async (t) => {
  const sessionDoc = {
    fields: {
      guestEmail: { stringValue: 'guest@example.com' },
      normalizedGuestEmail: { stringValue: 'guest@example.com' },
      guestUid: { stringValue: '' },
      podcastTitle: { stringValue: 'Private episode title' },
    },
  };
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (String(url).endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const token = JSON.parse(options.body).idToken;
      if (token === 'wrong-token') {
        return new Response(JSON.stringify({
          users: [{ email: 'wrong@example.com', emailVerified: true, localId: 'wrong-uid' }],
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        users: [{ email: 'guest@example.com', emailVerified: false, localId: 'guest-uid' }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).endsWith('/documents/podcast_sessions/podcast-1')) {
      return new Response(JSON.stringify(sessionDoc), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected fetch: ' + url);
  });

  const wrong = await worker.fetch(firebaseAuthed('/podcast-prep/access-check', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1' }),
    headers: { 'Content-Type': 'application/json' },
  }, 'wrong-token'), env);
  const wrongBody = await wrong.json();
  assert.equal(wrong.status, 200);
  assert.equal(wrongBody.ok, false);
  assert.equal(wrongBody.reason, 'wrong_email');
  assert.equal(wrongBody.invitedEmail, 'guest@example.com');
  assert.equal('podcastTitle' in wrongBody, false);

  const unverified = await worker.fetch(firebaseAuthed('/podcast-prep/access-check', {
    method: 'POST',
    body: JSON.stringify({ sessionId: 'podcast-1' }),
    headers: { 'Content-Type': 'application/json' },
  }, 'unverified-token'), env);
  const unverifiedBody = await unverified.json();
  assert.equal(unverified.status, 200);
  assert.equal(unverifiedBody.ok, false);
  assert.equal(unverifiedBody.reason, 'unverified');
  assert.equal(unverifiedBody.invitedEmail, 'guest@example.com');
  assert.equal('podcastTitle' in unverifiedBody, false);
});

test('admin Canva preview upload rejects authenticated non-admin users', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({ users: [{ email: 'staff@example.com', localId: 'staff-1' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Non-admin request must not reach Webflow');
  });
  const res = await worker.fetch(firebaseAuthed('/admin/canva-template-preview-image', {
    method: 'POST',
    body: previewImageForm(),
  }), env);
  const body = await res.json();
  assert.equal(res.status, 403);
  assert.equal(body.error, 'Forbidden');
  assert.equal(calls.length, 1);
});

test('admin Canva preview upload accepts verified admin user and returns permanent Webflow URL for Template 4', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      assert.equal(JSON.parse(options.body).idToken, 'firebase-id-token');
      return new Response(JSON.stringify({ users: [{ email: 'anmadaan@gmail.com', emailVerified:true, localId: 'admin-1' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url) === 'https://api.webflow.com/v2/sites/site-1/assets') {
      const body = JSON.parse(options.body);
      assert.match(body.fileName, /^wocult-canva-template4-\d+\.png$/);
      return new Response(JSON.stringify({
        id: 'admin-asset-1',
        uploadUrl: 'https://uploads.webflow.com/admin-asset-1',
        hostedUrl: 'https://cdn.webflow.com/admin-asset-1.png',
        uploadDetails: { key: 'asset-key' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url) === 'https://uploads.webflow.com/admin-asset-1') return new Response('', { status: 201 });
    if (String(url) === 'https://api.webflow.com/v2/assets/admin-asset-1') return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    throw new Error('Unexpected fetch: ' + url);
  });
  const res = await worker.fetch(firebaseAuthed('/admin/canva-template-preview-image', {
    method: 'POST',
    body: previewImageForm({ templateId: 'template4' }),
  }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.templateId, 'template4');
  assert.equal(body.webflowAssetId, 'admin-asset-1');
  assert.equal(body.previewImageUrl, 'https://cdn.webflow.com/admin-asset-1.png');
  assert.equal(calls.some((call) => call.url.includes('/documents/articles/')), false);
});

test('admin Canva preview upload rejects unknown template IDs, SVG and spoofed image content before Webflow', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/staff_access/anmadaan%40gmail.com')) return adminRecord();
    if (String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      return new Response(JSON.stringify({ users: [{ email: 'anmadaan@gmail.com', emailVerified:true, localId: 'admin-1' }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Invalid preview image must not reach Webflow');
  });
  const unknownTemplate = await worker.fetch(firebaseAuthed('/admin/canva-template-preview-image', {
    method: 'POST',
    body: previewImageForm({ templateId: 'template5' }),
  }), env);
  assert.equal(unknownTemplate.status, 400);
  assert.equal((await unknownTemplate.json()).error, 'Invalid template ID');

  const svg = await worker.fetch(firebaseAuthed('/admin/canva-template-preview-image', {
    method: 'POST',
    body: previewImageForm({ file: new File(['<svg><script>alert(1)</script></svg>'], 'preview.svg', { type: 'image/svg+xml' }) }),
  }), env);
  assert.equal(svg.status, 400);
  assert.equal((await svg.json()).error, 'Preview image must be JPEG, PNG or WebP');

  const spoofed = await worker.fetch(firebaseAuthed('/admin/canva-template-preview-image', {
    method: 'POST',
    body: previewImageForm({ file: new File(['<html><script>alert(1)</script></html>'], 'preview.png', { type: 'image/png' }) }),
  }), env);
  assert.equal(spoofed.status, 400);
  assert.equal((await spoofed.json()).error, 'Preview image content does not match its file type');
  assert.equal(calls.filter((call) => call.url === 'https://api.webflow.com/v2/sites/site-1/assets').length, 0);
});

test('image route uploads one Webflow asset, updates existing item and writes Firebase metadata', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const entry = { url: String(url), options };
    calls.push(entry);
    if (entry.url.includes('/documents/articles/article-1') && options.method !== 'PATCH') {
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url.includes('/documents/articles/article-1') && options.method === 'PATCH') {
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://api.webflow.com/v2/sites/site-1/assets') {
      return new Response(JSON.stringify({
        id: 'asset-1',
        uploadUrl: 'https://uploads.webflow.com/asset-1',
        hostedUrl: 'https://cdn.webflow.com/asset-1.jpg',
        uploadDetails: { key: 'asset-key', success_action_status: '201' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://uploads.webflow.com/asset-1') {
      return new Response('', { status: 201 });
    }
    if (entry.url === 'https://api.webflow.com/v2/assets/asset-1') {
      return new Response(JSON.stringify({ id: 'asset-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url.includes('/collections/news-collection/items/wf-news-1')) {
      return new Response(JSON.stringify({ id: 'wf-news-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://api.unsplash.com/photos/unsplash-1/download') {
      return new Response('{}', { status: 200 });
    }
    throw new Error('Unexpected fetch ' + entry.url);
  });

  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: imageForm() }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.webflowAssetId, 'asset-1');
  assert.equal(body.webflowImageUrl, 'https://cdn.webflow.com/asset-1.jpg');
  const firestoreRead = calls.find((c) => c.url.includes('/documents/articles/article-1') && c.options.method !== 'PATCH');
  assert.equal(firestoreRead.options.headers.Authorization, 'Bearer firebase-access-token');
  assert.equal(calls.some((c) => c.url === 'https://oauth2.googleapis.com/token'), false);
  assert.equal(calls.filter((c) => c.url === 'https://api.webflow.com/v2/sites/site-1/assets').length, 1);
  assert.equal(calls.some((c) => c.url.includes('/collections/news-collection/items/wf-news-1')), true);
  assert.equal(calls.some((c) => c.url.includes('/collections/news-collection/items') && !c.url.includes('wf-news-1')), false);
  const webflowPatch = calls.find((c) => c.url.includes('/collections/news-collection/items/wf-news-1'));
  const webflowBody = JSON.parse(webflowPatch.options.body);
  assert.equal(webflowBody.fieldData['news-image'].fileId, 'asset-1');
  assert.equal(webflowBody.fieldData['image-source'], 'unsplash');
  assert.equal(webflowBody.fieldData['image-attribution'], 'Photo by Photographer on Unsplash');
  assert.equal(webflowBody.fieldData['image-photographer-link'], 'https://unsplash.com/@photo');
  assert.equal(webflowBody.fieldData['image-source-link'], 'https://unsplash.com/photos/unsplash-1');
  const finalPatch = calls.filter((c) => c.url.includes('/documents/articles/article-1') && c.options.method === 'PATCH').pop();
  const imageFields = JSON.parse(finalPatch.options.body).fields;
  assert.equal(imageFields.imageWidth.integerValue, '1600');
  assert.equal(imageFields.imageHeight.integerValue, '900');
  assert.match(finalPatch.options.body, /"imageStatus"/);
  assert.match(finalPatch.options.body, /"completed"/);
  assert.match(finalPatch.options.body, /"webflowAssetId"/);
  assert.match(finalPatch.options.body, /"imageAttribution"/);
  assert.match(finalPatch.options.body, /Photo by Photographer on Unsplash/);
});

test('image route uses service-account OAuth when FIREBASE_ACCESS_TOKEN is absent', async (t) => {
  const baseServiceEnv = await serviceAccountEnv();
  const uploadEnv = {
    ...baseServiceEnv,
    FIREBASE_PRIVATE_KEY: baseServiceEnv.FIREBASE_PRIVATE_KEY.replace(/\n/g, '\\n'),
  };
  const calls = [];
  let jwtAssertion = '';
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const entry = { url: String(url), options };
    calls.push(entry);
    if (entry.url === 'https://oauth2.googleapis.com/token') {
      const params = new URLSearchParams(options.body);
      jwtAssertion = params.get('assertion') || '';
      const payload = decodeJwtPayload(jwtAssertion);
      assert.equal(params.get('grant_type'), 'urn:ietf:params:oauth:grant-type:jwt-bearer');
      assert.equal(payload.iss, uploadEnv.FIREBASE_CLIENT_EMAIL);
      assert.equal(payload.scope, 'https://www.googleapis.com/auth/datastore');
      assert.equal(payload.aud, 'https://oauth2.googleapis.com/token');
      return new Response(JSON.stringify({ access_token: 'oauth-access-token' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url.includes('/documents/articles/article-1') && options.method !== 'PATCH') {
      assert.equal(options.headers.Authorization, 'Bearer oauth-access-token');
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url.includes('/documents/articles/article-1') && options.method === 'PATCH') {
      assert.equal(options.headers.Authorization, 'Bearer oauth-access-token');
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://api.webflow.com/v2/sites/site-1/assets') {
      return new Response(JSON.stringify({
        id: 'asset-1',
        uploadUrl: 'https://uploads.webflow.com/asset-1',
        hostedUrl: 'https://cdn.webflow.com/asset-1.jpg',
        uploadDetails: { key: 'asset-key', success_action_status: '201' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://uploads.webflow.com/asset-1') return new Response('', { status: 201 });
    if (entry.url === 'https://api.webflow.com/v2/assets/asset-1') return new Response(JSON.stringify({ id: 'asset-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (entry.url.includes('/collections/news-collection/items/wf-news-1')) return new Response(JSON.stringify({ id: 'wf-news-1' }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (entry.url === 'https://api.unsplash.com/photos/unsplash-1/download') return new Response('{}', { status: 200 });
    throw new Error('Unexpected fetch ' + entry.url);
  });

  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: imageForm() }), uploadEnv);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.webflowImageUrl, 'https://cdn.webflow.com/asset-1.jpg');
  assert.ok(calls.filter((c) => c.url === 'https://oauth2.googleapis.com/token').length >= 1);
  const responseText = JSON.stringify(body);
  assert.equal(responseText.includes('oauth-access-token'), false);
  assert.equal(responseText.includes(jwtAssertion), false);
  assert.equal(responseText.includes(uploadEnv.FIREBASE_PRIVATE_KEY), false);
});

test('image route reports missing service-account secrets precisely', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    throw new Error('Missing service account should not call external services');
  });
  const uploadEnv = {
    ...env,
    FIREBASE_ACCESS_TOKEN: '',
    FIREBASE_CLIENT_EMAIL: '',
    FIREBASE_PRIVATE_KEY: '',
  };
  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: imageForm() }), uploadEnv);
  const body = await res.json();
  assert.equal(res.status, 500);
  assert.equal(body.error, 'Firebase service-account secrets are required for image upload');
  assert.equal(calls.length, 0);
});

test('image route reports OAuth token exchange failure without exposing secrets', async (t) => {
  const uploadEnv = await serviceAccountEnv();
  let jwtAssertion = '';
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (String(url) === 'https://oauth2.googleapis.com/token') {
      jwtAssertion = new URLSearchParams(options.body).get('assertion') || '';
      return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('OAuth failure should stop before Firestore or Webflow');
  });
  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: imageForm() }), uploadEnv);
  const body = await res.json();
  const responseText = JSON.stringify(body);
  assert.equal(res.status, 500);
  assert.equal(body.error, 'Firebase OAuth token exchange failed: invalid_grant');
  assert.equal(responseText.includes(uploadEnv.FIREBASE_PRIVATE_KEY), false);
  assert.equal(responseText.includes(jwtAssertion), false);
  assert.equal(responseText.includes('access_token'), false);
});

test('explicit article purpose behaves like the default article image route', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const entry = { url: String(url), options };
    calls.push(entry);
    if (entry.url.includes('/documents/articles/article-1')) {
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://api.webflow.com/v2/sites/site-1/assets') {
      return new Response(JSON.stringify({
        id: 'asset-article-explicit',
        uploadUrl: 'https://uploads.webflow.com/asset-article-explicit',
        hostedUrl: 'https://cdn.webflow.com/article-explicit.jpg',
        uploadDetails: {},
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://uploads.webflow.com/asset-article-explicit') return new Response('', { status: 201 });
    if (entry.url === 'https://api.webflow.com/v2/assets/asset-article-explicit') return new Response('{}', { status: 200 });
    if (entry.url.includes('/collections/news-collection/items/wf-news-1')) return new Response(JSON.stringify({ id: 'wf-news-1' }), { status: 200 });
    if (entry.url === 'https://api.unsplash.com/photos/unsplash-1/download') return new Response('{}', { status: 200 });
    throw new Error('Unexpected fetch ' + entry.url);
  });

  const res = await worker.fetch(authed('/news-briefs/image', {
    method: 'POST',
    body: imageForm({ purpose: 'article' }),
  }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.purpose, 'article');
  assert.equal(calls.some((c) => c.url.includes('/collections/news-collection/items/wf-news-1')), true);
  const finalPatch = calls.filter((c) => c.url.includes('/documents/articles/article-1') && c.options.method === 'PATCH').pop();
  assert.match(finalPatch.options.body, /"imageStatus"/);
  assert.match(finalPatch.options.body, /"webflowAssetId"/);
  assert.doesNotMatch(finalPatch.options.body, /"socialImageAssetId"/);
});

test('image route rejects unsupported purpose values before Firebase or Webflow calls', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    throw new Error('Invalid purpose should not call external services');
  });
  const res = await worker.fetch(authed('/news-briefs/image', {
    method: 'POST',
    body: imageForm({ purpose: 'avatar' }),
  }), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, 'Invalid image purpose');
  assert.equal(calls.length, 0);
});

test('social image purpose is no longer accepted by the article image route', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    throw new Error('Social purpose should be rejected before external calls');
  });
  const res = await worker.fetch(authed('/news-briefs/image', {
    method: 'POST',
    body: imageForm({ purpose: 'social' }),
  }), env);
  const body = await res.json();
  assert.equal(res.status, 400);
  assert.equal(body.error, 'Invalid image purpose');
  assert.equal(calls.length, 0);
});

test('computer upload writes upload source and clears Unsplash attribution fields', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const entry = { url: String(url), options };
    calls.push(entry);
    if (entry.url.includes('/documents/articles/article-1')) {
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://api.webflow.com/v2/sites/site-1/assets') {
      return new Response(JSON.stringify({
        id: 'asset-1',
        uploadUrl: 'https://uploads.webflow.com/asset-1',
        hostedUrl: 'https://cdn.webflow.com/asset-1.jpg',
        uploadDetails: {},
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://uploads.webflow.com/asset-1') return new Response('', { status: 201 });
    if (entry.url === 'https://api.webflow.com/v2/assets/asset-1') return new Response('{}', { status: 200 });
    if (entry.url.includes('/collections/news-collection/items/wf-news-1')) return new Response(JSON.stringify({ id: 'wf-news-1' }), { status: 200 });
    throw new Error('Unexpected fetch ' + entry.url);
  });

  const res = await worker.fetch(authed('/news-briefs/image', {
    method: 'POST',
    body: imageForm({ imageSource: 'uploaded', unsplashMetadata: '{}' }),
  }), env);
  assert.equal(res.status, 200);
  const webflowPatch = calls.find((c) => c.url.includes('/collections/news-collection/items/wf-news-1'));
  const webflowBody = JSON.parse(webflowPatch.options.body);
  assert.equal(webflowBody.fieldData['image-source'], 'upload');
  assert.equal(webflowBody.fieldData['image-attribution'], '');
  assert.equal(webflowBody.fieldData['image-photographer-link'], '');
  assert.equal(webflowBody.fieldData['image-source-link'], '');
  assert.equal(calls.some((c) => c.url.includes('/photos/unsplash-1/download')), false);
});

test('missing optional Unsplash attribution metadata does not crash image upload', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const entry = { url: String(url), options };
    calls.push(entry);
    if (entry.url.includes('/documents/articles/article-1')) {
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://api.webflow.com/v2/sites/site-1/assets') {
      return new Response(JSON.stringify({
        id: 'asset-1',
        uploadUrl: 'https://uploads.webflow.com/asset-1',
        hostedUrl: 'https://cdn.webflow.com/asset-1.jpg',
        uploadDetails: {},
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (entry.url === 'https://uploads.webflow.com/asset-1') return new Response('', { status: 201 });
    if (entry.url === 'https://api.webflow.com/v2/assets/asset-1') return new Response('{}', { status: 200 });
    if (entry.url.includes('/collections/news-collection/items/wf-news-1')) return new Response(JSON.stringify({ id: 'wf-news-1' }), { status: 200 });
    throw new Error('Unexpected fetch ' + entry.url);
  });
  const res = await worker.fetch(authed('/news-briefs/image', {
    method: 'POST',
    body: imageForm({ unsplashMetadata: '{}' }),
  }), env);
  assert.equal(res.status, 200);
  const webflowPatch = calls.find((c) => c.url.includes('/collections/news-collection/items/wf-news-1'));
  const webflowBody = JSON.parse(webflowPatch.options.body);
  assert.equal(webflowBody.fieldData['image-source'], 'unsplash');
  assert.equal(webflowBody.fieldData['image-attribution'], '');
  assert.equal(webflowBody.fieldData['image-photographer-link'], '');
  assert.equal(webflowBody.fieldData['image-source-link'], '');
});

test('image route rejects invalid file before Webflow', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).includes('/documents/articles/article-1')) {
      return new Response(JSON.stringify(articleDoc()), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    throw new Error('Unexpected Webflow call');
  });
  const form = imageForm();
  form.set('file', new File([new Uint8Array([1, 2, 3])], 'bad.png', { type: 'image/png' }));
  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: form }), env);
  assert.equal(res.status, 400);
  assert.equal(calls.length, 0);
});

test('Firebase document and Webflow item IDs must match', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    if (String(url).includes('/documents/articles/article-1') && options.method !== 'PATCH') {
      return new Response(JSON.stringify(articleDoc({ webflowItemId: { stringValue: 'different-item' } })), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    throw new Error('Unexpected fetch after mismatch');
  });
  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: imageForm() }), env);
  assert.equal(res.status, 409);
});

test('idempotent retry returns existing asset without new Webflow calls', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options = {}) => {
    calls.push({ url: String(url), options });
    return new Response(JSON.stringify(articleDoc({
      imageStatus: { stringValue: 'completed' },
      imageRequestId: { stringValue: 'article-1:unsplash-1:wocult-ai-search-goes-mainstream-in-india-a7k3.jpg' },
      webflowAssetId: { stringValue: 'asset-1' },
      webflowImageUrl: { stringValue: 'https://cdn.webflow.com/asset-1.jpg' },
      imageFilename: { stringValue: 'wocult-ai-search-goes-mainstream-in-india-a7k3.jpg' },
    })), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const res = await worker.fetch(authed('/news-briefs/image', { method: 'POST', body: imageForm() }), env);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.idempotent, true);
  assert.equal(calls.length, 1);
});


function adminRecord() {
  return Response.json({fields:{role:{stringValue:'admin'},status:{stringValue:'active'},email:{stringValue:'anmadaan@gmail.com'}}});
}
