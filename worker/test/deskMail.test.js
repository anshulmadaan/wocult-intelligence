import test from 'node:test';
import assert from 'node:assert/strict';
import { deskSend, deskOutside, deskTask, deskInbox, deskMailStatus, trustedSender } from '../src/deskMail.js';

const internal = [{ name: 'X-MS-Exchange-Organization-AuthAs', value: 'Internal' }];
const mail = (over = {}) => ({ id: 'm', subject: 'Re: [Wocult #7 v2] Draft', from: { emailAddress: { address: 'Ash@wocult.com' } }, receivedDateTime: '2026-12-25T12:00:00Z', uniqueBody: { content: 'Looks good' }, internetMessageHeaders: internal, ...over });
const box = (value, status = 200) => ({ token: async () => 't', fetch: async () => Response.json({ value }, { status }) });

test('desk mail goes only to the two editors', async () => {
  const sent = []; const send = async (_, m) => sent.push(m);
  assert.equal((await deskSend({}, { to: 'x@else.com', subject: 's', html: 'h' }, send)).ok, false);
  assert.equal((await deskSend({}, { to: 'divya@wocult.com', subject: 'a\r\nBcc: x', html: 'h' }, send)).ok, true);
  assert.equal(sent.length, 1); assert.equal(sent[0].subject, 'a Bcc: x');
});
test('inbox returns only tagged replies from the two editors', async () => {
  const r = await deskInbox({}, '2026-12-25T00:00:00Z', box([mail(), mail({ subject: 'Salary' }), mail({ from: { emailAddress: { address: 'z@z.com' } } })]));
  assert.equal(r.messages.length, 1); assert.deepEqual([r.messages[0].story, r.messages[0].version, r.messages[0].trusted], [7, 2, true]);
});
test('inbox reports missing permission without details', async () => {
  const r = await deskInbox({}, '2026-12-25T00:00:00Z', box([], 403)); assert.equal(r.ok, false); assert.match(r.error, /not allowed/);
});
test('a forged sender is not trusted', () => {
  assert.equal(trustedSender([]), false);
  assert.equal(trustedSender([{ name: 'Authentication-Results', value: 'spf=fail; dmarc=fail' }, { name: 'Authentication-Results', value: 'dmarc=pass' }]), false);
  assert.equal(trustedSender([{ name: 'Authentication-Results', value: 'dkim=pass; dmarc=pass action=none' }]), true);
});
test('status names permissions and never returns the token', async () => {
  const t = 'a.' + Buffer.from(JSON.stringify({ roles: ['Mail.Send'] })).toString('base64url') + '.c';
  const r = await deskMailStatus({}, async () => t); assert.deepEqual(r, { ok: true, can_send: true, can_read: false }); assert.ok(!JSON.stringify(r).includes(t));
});

test('outside mail: plain text, clean subject, and an unclear failure is never called safe to repeat', async () => {
  const sent = []; const m = { to: ['press@firm.com'], subject: 'Hello\r\nBcc: x', text: 'Dear team' };
  assert.deepEqual(await deskOutside({}, m, async (_, x) => sent.push(x)), { ok: true });
  assert.deepEqual(sent[0], { to: ['press@firm.com'], subject: 'Hello Bcc: x', text: 'Dear team' });
  assert.equal((await deskOutside({}, { ...m, text: ' ' }, async () => assert.fail())).ok, false);
  const unclear = await deskOutside({}, m, async () => { throw new Error('cut off'); }); assert.equal(unclear.ok, false); assert.equal(unclear.sure, false);
  const env = { MS_TENANT_ID: 't', MS_CLIENT_ID: 'c', MS_CLIENT_SECRET: 's' }, real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, o) => { calls.push([String(url), o]); return calls.length % 2 ? Response.json({ access_token: 'tok' }) : new Response(null, { status: 202 }); };
  try {
    assert.equal((await deskOutside(env, m)).ok, true); assert.match(calls[1][0], /users\/desk%40wocult\.com\/sendMail$/);
    const body = JSON.parse(calls[1][1].body); assert.equal(body.message.body.contentType, 'Text'); assert.equal(body.message.toRecipients.length, 1); assert.equal(body.saveToSentItems, true); assert.equal(body.message.attachments, undefined);
    assert.equal((await deskOutside(env, { ...m, html: '<p>Hi</p>', logo: 'aGk=' })).ok, true); const signed = JSON.parse(calls[3][1].body).message; assert.equal(signed.body.contentType, 'HTML'); assert.deepEqual([signed.attachments.length, signed.attachments[0].contentId, signed.attachments[0].isInline], [1, 'wocult-logo', true]);
    assert.equal((await deskOutside(env, { ...m, to: ['a@b.com', 'a@b.com', 'a@b.com', 'a@b.com'] })).sure, true); assert.equal(calls.length, 4);
  } finally { globalThis.fetch = real; }
});

test('a task email goes to the person who got the task, and an unclear answer is not called certain', async () => {
  const sent = [], m = { to: 'harvi@wocult.com', subject: 'New task\r\nBcc: x', html: '<p>Hi</p>' };
  assert.deepEqual(await deskTask({}, m, async (_, x) => sent.push(x)), { ok: true });
  assert.equal(sent[0].to, 'harvi@wocult.com'); assert.equal(sent[0].subject, 'New task Bcc: x');
  assert.equal((await deskTask({}, { ...m, html: '' }, async () => assert.fail())).ok, false);
  const unclear = await deskTask({}, m, async () => { throw new Error('cut off'); }); assert.equal(unclear.ok, false); assert.equal(unclear.sure, false);
});
