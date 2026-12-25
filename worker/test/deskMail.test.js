import test from 'node:test';
import assert from 'node:assert/strict';
import { deskSend, deskInbox, deskMailStatus, trustedSender } from '../src/deskMail.js';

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
