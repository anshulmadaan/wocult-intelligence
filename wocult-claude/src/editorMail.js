// A plain email from studio@wocult.com to Anshul or Divya, when one of them asks for it in a chat (Anshul, 29 December 2026).
// The two addresses are fixed in PEOPLE and the mail service refuses any other, so this can never write to anyone else.
import { b64url, escapeHtml, need } from "./lib.js";
import { PEOPLE, richText } from "./desk.js";

export const EMAILS_A_DAY = 20;

// "# " starts a heading, and lines that start with ">" stand together in a yellow box. The rest is ordinary text.
// richText escapes everything, so the message can never add its own HTML.
export function editorEmail(message, to, from) {
  let html = "", text = [], box = [];
  const flush = () => {
    if (text.length) html += richText(text.join("\n"));
    if (box.length) html += `<div style="background:#FFF6DC;border:1px solid #E3C766;border-radius:4px;padding:14px 16px 1px;margin:0 0 14px">${richText(box.join("\n"))}</div>`;
    text = []; box = [];
  };
  for (const line of message.replace(/\r/g, "").split("\n")) {
    const heading = line.match(/^(#{1,3})\s+(.+)$/), boxed = line.match(/^>\s?(.*)$/);
    if (heading || (boxed ? text.length : box.length)) flush();
    if (heading) { const h = heading[1].length === 1 ? "h1" : "h2"; html += `<${h} style="margin-top:24px">${escapeHtml(heading[2])}</${h}>`; }
    else if (boxed) box.push(boxed[1]);
    else text.push(line);
  }
  flush();
  const answer = from === to ? "Replies to it are not read. Please answer in the chat." : `Replies to it are not read. Please write to ${PEOPLE[from].email}.`;
  return `${html}<p class="m" style="border-top:1px solid #CFC7BA;margin-top:24px;padding-top:14px">Claude sent this email because ${from === to ? "you" : PEOPLE[from].name} asked for it in a chat. ${answer}</p>`;
}

export async function emailEditors(d, { to, asked_by: from, subject, message }) {
  const day = new Date(Date.now() - 86400000).toISOString(), people = [...new Set(to)], email = {};
  const { n } = await d.q("SELECT count(*) AS n FROM events WHERE story_id IS NULL AND type = 'editor_email' AND at > ?", day).first();
  need(n + people.length <= EMAILS_A_DAY, `The desk sends at most ${EMAILS_A_DAY} such emails in 24 hours. Nothing was sent.`);
  for (const who of people) {
    const name = PEOPLE[who].name, key = `mail:${b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode([who, subject, message].join("\n"))))}`;
    // Noted before it is sent, so the same email cannot go twice if a call is repeated.
    const first = await d.q("INSERT OR IGNORE INTO events (story_id, at, who, type, text, message_id) VALUES (NULL, ?, ?, 'editor_email', ?, ?)", new Date().toISOString(), from, `To ${name}: ${subject}`, key).run();
    if (!first.meta.changes) { email[name] = "not sent again: this exact email has already gone to them"; continue; }
    const r = await d.mail(subject, () => editorEmail(message, who, from), [who]).catch(() => ({ [name]: "not confirmed: the mail service gave no answer, so it may or may not have gone out" }));
    if (r[name] !== "sent") await d.q("DELETE FROM events WHERE message_id = ?", key).run();
    email[name] = r[name];
  }
  return { from: "studio@wocult.com", email };
}
