// Email to people outside Wocult, from desk@wocult.com (Anshul, 28 December 2026).
// Claude writes it. Both editors get the exact text and addresses, and it leaves only when one of them gives the
// 6-digit code. Unattended scans read outside pages, so no tool may ever send one of these by itself.
import { escapeHtml, need } from "./lib.js";
import { signedForMail, signedForPage, unmarked } from "./signature.js";

export const OUTBOX_SCHEMA = ["CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, batch TEXT NOT NULL, firm TEXT NOT NULL, recipients TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, asked_at TEXT NOT NULL, answered_by TEXT, answered_at TEXT, error TEXT)"];
export const ADDRESS = /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/i;
const MAX_WRONG = 5;
const now = () => new Date().toISOString();

export async function addToOutbox(db, emails) {
  need(emails.every((e) => !/\u2014/.test(e.subject + e.body)), "One of the emails has an em dash. Rewrite it.");
  need(emails.every((e) => !/\[[^\]]{2,40}\]/.test(e.subject + e.body)), "One of the emails still has a bracket to fill in.");
  const all = emails.flatMap((e) => e.to.map((t) => t.toLowerCase()));
  need(new Set(all).size === all.length, "The same address is in two of these emails.");
  const { results } = await db.prepare("SELECT recipients, subject FROM outbox WHERE status IN ('waiting','sending','sent','unsure')").all();
  for (const e of emails) need(!results.some((r) => r.subject === e.subject && JSON.parse(r.recipients).some((t) => e.to.some((x) => x.toLowerCase() === t.toLowerCase()))), `The email to ${e.firm} has already been sent or is waiting for an answer.`);
  const batch = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await db.batch(emails.map((e) => db.prepare("INSERT INTO outbox (batch, firm, recipients, subject, body, status, asked_at) VALUES (?, ?, ?, ?, ?, 'waiting', ?)").bind(batch, e.firm, JSON.stringify(e.to), e.subject, e.body, now())));
  return batch;
}
export const batchOf = async (db, batch) => (await db.prepare("SELECT * FROM outbox WHERE batch = ? ORDER BY id").bind(batch).all()).results;

const STATE = { waiting: "Waiting for your answer", sending: "Being sent", sent: "Sent", failed: "Not sent", unsure: "We could not confirm that it was sent. Look in the Sent folder of desk@wocult.com before anyone sends it again.", dropped: "Not to be sent" };
// The next 9 am in India.
export const nineAm = (from = Date.now()) => { const d = new Date(from + 60000), at = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 3, 30); return new Date(at > from + 60000 ? at : at + 86400000).toISOString(); };
const ist = (t, o) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", ...o }).format(new Date(t)), dayOf = (t) => (ist(t, { dateStyle: "short" }) === ist(Date.now(), { dateStyle: "short" }) ? "today" : ist(t, { weekday: "long", day: "numeric", month: "long" }));
export const outboxPage = (rows, names, wrong = "", plan = null) => {
  const waiting = rows.filter((r) => ["waiting", "failed"].includes(r.status));
  const one = (r) => { const open = waiting.includes(r); return `<section style="border-top:1px solid #CFC7BA;padding:18px 0">${open ? `<label class="check" style="margin:0 0 8px"><input type="checkbox" name="id" value="${r.id}" checked> <b>Send this one</b></label>` : ""}<h2 style="margin:0 0 6px">${escapeHtml(r.firm)}</h2><p style="margin:0"><b>To:</b> ${escapeHtml(JSON.parse(r.recipients).join(", "))}<br><b>Subject:</b> ${escapeHtml(r.subject)}</p>${signedForPage(r.body)}${r.status === "waiting" ? "" : `<p><b>${STATE[r.status]}</b>${r.error ? ` ${escapeHtml(r.error)}` : ""}${r.answered_by ? ` (${escapeHtml(names[r.answered_by] || "")})` : ""}</p>`}</section>`; };
  // One text for everyone, with only the greeting changing: show it once (Anshul, 28 December 2026).
  const split = (r) => { const at = r.body.indexOf("\n"); return [r.body.slice(0, at), r.body.slice(at).trim()]; }, same = rows.length > 2 && rows.every((r) => r.subject === rows[0].subject && split(r)[1] === split(rows[0])[1]);
  const short = (r) => { const open = waiting.includes(r), told = r.status === "waiting" ? "" : `<br><b>${STATE[r.status]}</b>${r.error ? ` ${escapeHtml(r.error)}` : ""}`, words = `<b>${escapeHtml(r.firm)}</b><br>${escapeHtml(JSON.parse(r.recipients).join(", "))}<br><span style="color:#6B665F">${escapeHtml(split(r)[0])}</span>${told}`; return `<div style="border-top:1px solid #CFC7BA;padding:10px 0;overflow-wrap:anywhere">${open ? `<label class="check" style="margin:0;font-weight:400"><input type="checkbox" name="id" value="${r.id}" checked> <span>${words}</span></label>` : words}</div>`; };
  const list = same ? `<h2 class="part">The text, the same for everyone</h2><p><b>Subject:</b> ${escapeHtml(rows[0].subject)}</p>${signedForPage(split(rows[0])[1])}<h2 class="part">Who gets it, each in a separate email</h2>${rows.map(short).join("")}` : rows.map(one).join("");
  if (plan && waiting.length) { const chosen = rows.filter((r) => plan.ids.includes(r.id)), going = chosen.some((r) => r.status !== "waiting"); return `<h1>${chosen.length === 1 ? "One email is" : `${chosen.length} emails are`} set to go ${going ? "out now" : `at 9 am, ${dayOf(plan.at)}`}</h1><p>${escapeHtml(names[plan.who] || "")} gave the code. ${going ? "They go out a few at a time." : "You can close this page. Both of you get an email when they have gone."}</p><p>Only these exact emails will go. If a word or an address changes before then, nothing is sent and you are told.</p><form method="post"><button name="do" value="cancel">${going ? "Stop the ones still waiting" : "Cancel, do not send them"}</button></form><h2 class="part">What will go out</h2><p><b>Subject:</b> ${escapeHtml(chosen[0].subject)}</p>${signedForPage(chosen[0].body)}<h2 class="part">To</h2>${chosen.map((r) => `<div style="border-top:1px solid #CFC7BA;padding:10px 0;overflow-wrap:anywhere"><b>${escapeHtml(r.firm)}</b><br>${escapeHtml(JSON.parse(r.recipients).join(", "))}${r.status === "waiting" ? "" : `<br><b>${STATE[r.status]}</b>`}</div>`).join("")}`; }
  if (!waiting.length) return `<h1>These emails have been answered</h1>${list}`;
  return `<h1>${waiting.length === 1 ? "One email" : `${waiting.length} emails`} to send from desk@wocult.com</h1>${wrong ? `<p role="alert" style="color:#B3261E"><b>${escapeHtml(wrong)}</b></p>` : ""}<p>Untick any you do not want. Nothing goes out without your code.</p><form method="post">${list}<label for="c">Your 6-digit code</label><input id="c" type="password" name="code" inputmode="numeric" autocomplete="off" maxlength="6"><button name="do" value="nine">Send at 9 am, ${dayOf(nineAm())}</button> <button name="do" value="send">Send now</button></form>`;
};

// A long list goes out a few at a time, because Cloudflare limits what one page load may do.
export const EACH_GO = 6;
// The exact emails an editor agreed to. If anything in them changes later, this no longer matches.
const printOf = async (rows) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(rows.map((r) => [r.id, r.recipients, r.subject, r.body])))))].map((x) => x.toString(16).padStart(2, "0")).join("");
export const planOf = async (meta, batch) => JSON.parse((await meta(`outbox_at:${batch}`)) || "null");
// An editor gives the code now, and the emails go at 9 am. The plan is signed with the Worker's own key, so nobody can make or change one without a right code.
export async function planOutbox({ db, meta, setMeta, codeIsRight, sign }, batch, ids, who, code) {
  const key = `outbox_wrong:${batch}`, wrong = Number((await meta(key)) || 0), rows = (await batchOf(db, batch)).filter((r) => ids.includes(r.id) && r.status === "waiting");
  if (wrong >= MAX_WRONG) return "Too many wrong codes. These emails are locked. Ask for them in the Claude chat.";
  if (!rows.length) return "Tick at least one email.";
  if (!(await codeIsRight(code))) { await setMeta(key, wrong + 1); return "That code is not right. Nothing is planned."; }
  const at = nineAm(), list = rows.map((r) => r.id);
  await setMeta(`outbox_at:${batch}`, JSON.stringify({ at, who, ids: list, sig: await sign("outboxat", batch, who, at, list.join(","), await printOf(rows)) }));
  return "";
}
// Runs each minute. Returns null when nothing is due, or what happened: { batch, plan, rows, stopped }, with rows only at the end.
export async function runPlan({ db, send, meta, setMeta, sign, same }) {
  const { results } = await db.prepare("SELECT key, value FROM meta WHERE key LIKE 'outbox_at:%'").all();
  for (const x of results) {
    const batch = x.key.slice(10), plan = JSON.parse(x.value), late = Date.now() - Date.parse(plan.at); if (late < 0) continue;
    const rows = (await batchOf(db, batch)).filter((r) => plan.ids.includes(r.id)), left = rows.filter((r) => r.status === "waiting"), end = async (stopped) => { await db.prepare("DELETE FROM meta WHERE key = ?").bind(x.key).run(); return { batch, plan, rows, stopped }; };
    if (!(await same(String(plan.sig), await sign("outboxat", batch, plan.who, plan.at, plan.ids.join(","), await printOf(rows))))) return end("The emails or the plan changed after the code was given, so the desk stopped.");
    if (!left.length) return end("");
    if (late > 3 * 3600000) return end("The desk could not send them within three hours of 9 am, so it stopped.");
    await sendOutbox({ db, send, meta, setMeta, codeGiven: true }, batch, left.slice(0, EACH_GO).map((r) => r.id), plan.who);
    return { batch, plan };
  }
  return null;
}
// The code is compared by the caller's check and never stored. Each email is taken once, so two editors cannot send it twice.
export async function sendOutbox({ db, send, meta, setMeta, codeIsRight, codeGiven = false }, batch, ids, who, code) {
  const key = `outbox_wrong:${batch}`, wrong = Number((await meta(key)) || 0);
  if (wrong >= MAX_WRONG) return "Too many wrong codes. These emails are locked. Ask for them in the Claude chat.";
  if (!ids.length) return "Tick at least one email.";
  if (!codeGiven && !(await codeIsRight(code))) { await setMeta(key, wrong + 1); return "That code is not right. Nothing was sent."; }
  for (const r of await batchOf(db, batch)) {
    if (!ids.includes(r.id)) continue;
    const mine = await db.prepare("UPDATE outbox SET status = 'sending', answered_by = ?, answered_at = ?, error = NULL WHERE id = ? AND status IN ('waiting','failed')").bind(who, now(), r.id).run();
    if (!mine.meta.changes) continue;
    const x = await send({ to: JSON.parse(r.recipients), subject: r.subject, text: unmarked(r.body), ...signedForMail(r.body) }).catch(() => ({ ok: false, sure: false, error: "" }));
    await db.prepare("UPDATE outbox SET status = ?, error = ? WHERE id = ?").bind(x.ok ? "sent" : x.sure ? "failed" : "unsure", x.ok ? null : x.error || null, r.id).run();
  }
  return "";
}
