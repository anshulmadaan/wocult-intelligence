import { getMicrosoftToken, sendMicrosoftMail, sendDeskMail, safeMailDiagnostic } from './microsoftMail.js';

// The desk can write to, and read replies from, these two people only.
export const DESK_PEOPLE = ['ash@wocult.com', 'divya@wocult.com'];
const MAILBOX = 'studio@wocult.com';
const TAG = /\[Wocult #(\d+) v(\d+)\]/;

export async function deskSend(env, { to, subject, html } = {}, send = sendMicrosoftMail) {
  if (!DESK_PEOPLE.includes(to)) return { ok: false, error: 'That person is not on the desk list.' };
  if (typeof subject !== 'string' || !subject.trim() || typeof html !== 'string' || html.length > 400000) return { ok: false, error: 'The email is empty or too long.' };
  try {
    await send(env, { to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 240), html });
    return { ok: true };
  } catch (error) {
    const { stage, status, code, message } = safeMailDiagnostic(error);
    return { ok: false, error: message, stage, status, code };
  }
}

// A new task on the To-do page, from studio@wocult.com. The desk calls this only for an active member of the team.
export async function deskTask(env, { to, subject, html } = {}, send = sendMicrosoftMail) {
  if (typeof subject !== 'string' || !subject.trim() || typeof html !== 'string' || html.length > 60000) return { ok: false, sure: true, error: 'The email is empty or too long.' };
  try {
    await send(env, { to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 240), html });
    return { ok: true };
  } catch (error) {
    const { stage, status, code, message } = safeMailDiagnostic(error);
    return { ok: false, sure: stage === 'token' || (status >= 400 && status < 500) || code === 'invalid_recipient', error: message, code };
  }
}

// Email to people outside Wocult, from desk@wocult.com. The desk calls this only after an editor has approved
// the exact text and address with the 6-digit code (wocult-claude/src/outbox.js).
export async function deskOutside(env, { to, subject, text, html, logo } = {}, send = sendDeskMail) {
  if (typeof subject !== 'string' || !subject.trim() || typeof text !== 'string' || !text.trim() || text.length > 10000) return { ok: false, sure: true, error: 'The email is empty or too long.' };
  try {
    await send(env, { to, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 200), text, ...(typeof html === 'string' && html.length < 20000 && typeof logo === 'string' && logo.length < 30000 && { html, logo }) });
    return { ok: true };
  } catch (error) {
    const { stage, status, code, message } = safeMailDiagnostic(error);
    // Without a clear refusal the email may still have gone out, so nobody should send it again unchecked.
    return { ok: false, sure: stage === 'token' || (status >= 400 && status < 500) || code === 'invalid_recipient', error: message, code };
  }
}

// Names of the permissions Microsoft granted. The token itself is never returned.
export async function deskMailStatus(env, token = getMicrosoftToken) {
  try {
    const part = (await token(env)).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { roles = [] } = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, '=')));
    return { ok: true, can_send: roles.includes('Mail.Send'), can_read: roles.some(r => r === 'Mail.Read' || r === 'Mail.ReadWrite') };
  } catch (error) {
    return { ok: false, can_send: false, can_read: false, error: safeMailDiagnostic(error, 'token').message };
  }
}

// Anyone can type a sender's name on an email. Trust it only when Exchange says the message
// came from inside the organisation, or the domain's own checks passed.
export function trustedSender(headers = []) {
  const get = name => headers.filter(h => h?.name?.toLowerCase() === name).map(h => String(h.value));
  if (get('x-ms-exchange-organization-authas').some(v => v.trim().toLowerCase() === 'internal')) return true;
  const results = get('authentication-results');
  return results.length > 0 && /\bdmarc=pass\b/i.test(results[0]);
}

export async function deskInbox(env, since, deps = {}) {
  const when = new Date(since);
  if (Number.isNaN(when.getTime())) return { ok: false, error: 'Bad start time.', messages: [] };
  try {
    const bearer = await (deps.token || getMicrosoftToken)(env);
    const url = new URL(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MAILBOX)}/mailFolders/inbox/messages`);
    url.searchParams.set('$filter', `receivedDateTime ge ${when.toISOString()}`);
    url.searchParams.set('$orderby', 'receivedDateTime asc');
    url.searchParams.set('$top', '50');
    url.searchParams.set('$select', 'id,subject,from,receivedDateTime,uniqueBody,internetMessageHeaders');
    const messages = [];
    let next = url.toString(), last = when.toISOString(), complete = true;
    for (let page = 0; next; page++) {
      if (page === 5) { complete = false; break; }
      const response = await (deps.fetch || fetch)(next, { redirect: 'manual', headers: { Authorization: `Bearer ${bearer}`, Prefer: 'outlook.body-content-type="text"' } });
      if (response.status !== 200) return { ok: false, status: response.status, error: response.status === 403 ? 'Microsoft has not allowed this app to read the mailbox.' : 'Microsoft did not return the mailbox.', messages: [] };
      const data = await response.json();
      for (const m of data.value || []) {
        last = m.receivedDateTime || last;
        const from = m.from?.emailAddress?.address?.toLowerCase(), tag = String(m.subject || '').match(TAG);
        if (!DESK_PEOPLE.includes(from) || !tag) continue;
        messages.push({ id: m.id, from, story: Number(tag[1]), version: Number(tag[2]), at: m.receivedDateTime, trusted: trustedSender(m.internetMessageHeaders), text: String(m.uniqueBody?.content || '').slice(0, 20000) });
      }
      const link = data['@odata.nextLink'];
      next = typeof link === 'string' && link.startsWith('https://graph.microsoft.com/') ? link : null;
    }
    return { ok: true, messages, last, complete };
  } catch (error) {
    return { ok: false, error: safeMailDiagnostic(error, 'token').message, messages: [] };
  }
}
