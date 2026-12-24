import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../src/index.js';
import { tidyHeadline } from '../src/headline.js';
import { allowedFeedUrl } from '../src/feedProxy.js';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
const env = { FIREBASE_PROJECT_ID: 'wocult-tasks', FIREBASE_WEB_API_KEY: 'k', FIREBASE_CLIENT_EMAIL: 'a@b.co', FIREBASE_PRIVATE_KEY: privateKey, ANTHROPIC_API_KEY: 'secret', WORKER_ADMIN_TOKEN: 'admin-token' };
const users = {
  staff: { localId: 'u1', email: 'staff@wocult.com', emailVerified: true },
  revoked: { localId: 'u2', email: 'old@wocult.com', emailVerified: true },
  writer: { localId: 'w1', email: 'writer@x.com', emailVerified: true },
  pending: { localId: 'w2', email: 'pending@x.com', emailVerified: true },
};
const S = (o) => ({ fields: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v }])) });
const docs = {
  'staff_access/staff@wocult.com': S({ email: 'staff@wocult.com', status: 'active', role: 'staff' }),
  'staff_access/old@wocult.com': S({ email: 'old@wocult.com', status: 'revoked', role: 'staff' }),
  'guest_writers/w1': S({ status: 'approved' }), 'guest_writers/w2': S({ status: 'pending' }),
  'interview_sessions/INT-ABCD-2345': S({ status: 'in_progress' }), 'interview_sessions/INT-SUBM-2345': S({ status: 'submitted' }),
  'interview_sessions/INT-DONE-2345': S({ status: 'final' }), 'interview_sessions/INT-ARCH-2345': S({ status: 'seen', archived: true }),
  'editorial_config/editorial_brief': S({ refine: 'HOUSE BRIEF', interviewAnswers: 'INTERVIEW BRIEF' }),
};
function setup(t, feeds = {}) {
  const ai = [], out = [];
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (input, init = {}) => {
    const url = new URL(String(input)); out.push(url.toString());
    if (url.host === 'identitytoolkit.googleapis.com') { const u = users[JSON.parse(init.body).idToken]; return Response.json(u ? { users: [u] } : { error: {} }, { status: u ? 200 : 400 }); }
    if (url.host === 'oauth2.googleapis.com') return Response.json({ access_token: 't', expires_in: 3600 });
    if (url.host === 'firestore.googleapis.com') { const k = decodeURIComponent(url.pathname.split('/documents/')[1]); return docs[k] ? Response.json({ name: k, ...docs[k] }) : Response.json({}, { status: 404 }); }
    if (url.host === 'api.anthropic.com') { ai.push(JSON.parse(init.body)); return Response.json({ content: [{ type: 'text', text: 'ok' }] }); }
    if (feeds[url.toString()]) return feeds[url.toString()]();
    throw new Error('unexpected ' + url);
  });
  return { ai, out };
}
const ask = (token, body = {}, e = env) => worker.fetch(new Request('https://w.test/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify({ briefType: 'refine', model: 'claude-opus-5-6', max_tokens: 900, messages: [{ role: 'user', content: 'Hello' }], ...body }) }), e);

test('/generate refuses callers without access, and never reaches Anthropic', async (t) => {
  const { ai } = setup(t);
  for (const [token, body, status] of [
    [null, {}, 401], ['forged', {}, 401], ['revoked', {}, 403], ['pending', {}, 403],
    [null, { interviewKey: 'INT-NOPE-2345' }, 403], [null, { interviewKey: 'INT-DONE-2345', briefType: 'interviewAnswers' }, 403],
    [null, { interviewKey: 'INT-ARCH-2345', briefType: 'interviewAnswers' }, 403], [null, { interviewKey: '../staff_access/x' }, 401],
    [null, { interviewKey: 'INT-ABCD-2345', briefType: 'generation' }, 403], ['writer', { briefType: 'news_brief' }, 403],
    ['forged', { interviewKey: 'INT-ABCD-2345', briefType: 'interviewAnswers' }, 401],
  ]) {
    const res = await ask(token, body);
    assert.equal(res.status, status, JSON.stringify([token, body]));
    assert.ok((await res.json()).error.message);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  }
  assert.equal(ai.length, 0);
});
test('/generate still works for staff, approved writers and open interviews', async (t) => {
  const { ai } = setup(t);
  assert.equal((await ask('staff', { tools: [{ type: 'web_search_20250305', name: 'web_search' }] })).status, 200);
  assert.equal(ai[0].model, 'claude-sonnet-4-6'); assert.equal(ai[0].max_tokens, 900); assert.equal(ai[0].tools.length, 1);
  assert.equal(ai[0].messages[0].content, 'HOUSE BRIEF\n\nHello');
  assert.equal((await ask('writer')).status, 200);
  for (const interviewKey of ['INT-ABCD-2345', 'INT-SUBM-2345']) assert.equal((await ask(null, { interviewKey, briefType: 'interviewAnswers', tools: [{ name: 'web_search' }] })).status, 200);
  assert.equal(ai[3].tools, undefined); assert.match(ai[3].messages[0].content, /^INTERVIEW BRIEF/);
  assert.ok(!JSON.stringify(ai).includes('interviewKey'));
});
test('staff can still check the house brief without calling Anthropic', async (t) => {
  const { ai } = setup(t);
  assert.equal((await (await ask('staff', { debugBrief: true })).json()).debugMode, true);
  assert.equal(ai.length, 0);
});
test('/generate caps length and tokens, drops unknown fields and applies the rate limit', async (t) => {
  const { ai } = setup(t);
  await ask('staff', { max_tokens: 64000, stream: true, system: 'x', tools: [{ name: 'bash' }] });
  assert.deepEqual(Object.keys(ai[0]).sort(), ['max_tokens', 'messages', 'model']); assert.equal(ai[0].max_tokens, 3000);
  assert.equal((await ask('staff', { messages: [] })).status, 400);
  assert.equal((await ask('staff', { messages: [{ role: 'user', content: 'x'.repeat(400001) }] })).status, 413);
  const keys = []; const limited = { ...env, AI_LIMITER: { limit: async ({ key }) => { keys.push(key); return { success: false }; } } };
  assert.equal((await ask('staff', {}, limited)).status, 429); assert.deepEqual(keys, ['staff:u1']); assert.equal(ai.length, 1);
});
test('/proxy serves only the news feeds and does not follow them elsewhere', async (t) => {
  const { out } = setup(t, {
    'https://www.hrkatha.com/category/news/feed/': () => new Response('<rss/>'),
    'https://www.hrkatha.com/moved/': () => new Response(null, { status: 301, headers: { Location: '/category/news/feed/' } }),
    'https://www.hrkatha.com/away/': () => new Response(null, { status: 302, headers: { Location: 'https://evil.example/' } }),
  });
  const get = (u) => worker.fetch(new Request('https://w.test/proxy?url=' + encodeURIComponent(u)), env);
  assert.equal(await (await get('https://www.hrkatha.com/category/news/feed/')).text(), '<rss/>');
  assert.equal(await (await get('https://www.hrkatha.com/moved/')).text(), '<rss/>');
  for (const u of ['https://www.hrkatha.com/away/', 'https://evil.example/', 'http://www.hrkatha.com/', 'https://www.hrkatha.com.evil.example/', 'https://www.hrkatha.com@evil.example/', 'nonsense']) assert.equal((await get(u)).status, 403, u);
  assert.ok(!out.some((u) => u.includes('evil')));
});
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fn = (name) => { const a = html.indexOf('function ' + name + '('); assert.ok(a >= 0, name); return html.slice(a, html.indexOf('\nfunction ', a + 1)) + '\n'; };
test('every feed the dashboard reads is allowed', () => {
  const feeds = [...fn('loadAll').matchAll(/\{url:'([^']+)'/g)].map((m) => m[1]);
  assert.ok(feeds.length >= 10); for (const f of feeds) assert.ok(allowedFeedUrl(f), f);
});
test('headlines keep their capitals', () => {
  assert.equal(tidyHeadline('  Google cuts   jobs in India '), 'Google cuts jobs in India');
  assert.equal(tidyHeadline('infosys returns to Pune'), 'Infosys returns to Pune');
  assert.equal(tidyHeadline('iPhone maker hires in Chennai'), 'iPhone maker hires in Chennai');
  assert.equal(tidyHeadline('H-1B fees rise'), 'H-1B fees rise'); assert.equal(tidyHeadline(null), '');
});
test('dashboard sends sign-in for staff and the link key for interview guests', async () => {
  const calls = []; const c = { window: { _guestInterviewKey: 'INT-ABCD-2345' }, currentAccessKey: '', currentAccessMode: 'staff', WORKER: 'https://w.test', JSON, workerFetchWithFirebaseAuth: (p) => calls.push(['auth', p]), fetch: (u, o) => calls.push([u, JSON.parse(o.body)]) };
  vm.createContext(c); vm.runInContext(fn('aiFetch'), c);
  c.aiFetch({ body: '{"a":1}' }); c.currentAccessMode = 'guest'; c.aiFetch({ body: '{"a":1}' });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [['auth', '/generate'], ['https://w.test/generate', { a: 1, interviewKey: 'INT-ABCD-2345' }]]);
  assert.doesNotMatch(html.replace(fn('aiFetch'), ''), /fetch\(WORKER ?\+ ?'\/generate'/);
});
test('a long view is one record from review to submission, even if submitted at once', async () => {
  const store = new Map(); let n = 0, fail = false;
  const col = { add: async (d) => { if (fail) throw new Error('offline'); await new Promise((r) => setTimeout(r, 5)); const id = 'doc' + ++n; store.set(id, d); return { id }; }, doc: (id) => ({ set: async (d) => store.set(id, { ...store.get(id), ...d }) }) };
  const c = { db: { collection: () => col }, firebase: { firestore: { FieldValue: { serverTimestamp: () => 'now' } } }, fbToast() {}, clearUnsavedChanges() {}, console: { warn() {} }, WeakMap, Promise, Object };
  vm.createContext(c); vm.runInContext('var longViewDraftSaves = new WeakMap();' + fn('saveLongViewDraft') + fn('savedLongViewDraftId') + fn('saveArticleToFirebase'), c);
  const story = {};
  c.saveLongViewDraft(story, { title: 'A', body: '<p>one</p>' }); c.saveLongViewDraft(story, { title: 'B', body: '<p>two</p>' });
  const id = await c.savedLongViewDraftId(story); await c.saveArticleToFirebase({ title: 'C', body: '<p>three</p>' }, 'submitted', id);
  assert.equal(store.size, 1); assert.equal(store.get('doc1').status, 'submitted'); assert.equal(store.get('doc1').title, 'C');
  fail = true; const other = {}; await c.saveLongViewDraft(other, { body: '' }); assert.equal(await c.savedLongViewDraftId(other), '');
  assert.doesNotMatch(fn('finishProceedToReview'), /body: content\b/);
});
