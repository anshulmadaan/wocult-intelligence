// Emails a person when somebody gives them a task on the To-do page (Anshul, 29 December 2026).
// The desk looks for new tasks each minute, so the email goes even if the page was closed straight after saving.
import { firestore, safeId } from "./firestore.js";
import { escapeHtml } from "./lib.js";

export const TASK_SCHEMA = ["CREATE TABLE IF NOT EXISTS task_mail (task_id TEXT PRIMARY KEY, sent_to TEXT NOT NULL, status TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, error TEXT)"];
const PAGE = "https://intelligence.wocult.com/", LEVEL = { high: "High", medium: "Medium", low: "Low" }, TRIES = 5;
const day = (v) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(`${v}T00:00:00Z`));

export const taskEmail = (t, person, moved = false) => {
  const same = !moved && t.createdByEmail?.toLowerCase() === t.assignedToEmail, by = t.createdByName || t.createdByEmail, row = (k, v) => `<p style="margin:0 0 6px"><b>${k}:</b> ${escapeHtml(v)}</p>`;
  return {
    subject: moved ? `A task is now yours: ${t.title}` : `New task${same ? "" : ` from ${by}`}: ${t.title}`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#FAF7F2;color:#2E2E30;font:16px/1.6 Arial,sans-serif"><div style="max-width:640px;margin:0 auto;padding:28px 20px"><p style="font:700 15px Merriweather,Georgia,serif;letter-spacing:1px;margin:0 0 22px">WOCULT INTELLIGENCE</p><p>Hello ${escapeHtml(String(person.name || "").split(" ")[0])},</p><p>${moved ? `This task has been moved to you. ${escapeHtml(by)} added it.` : same ? "You added a task for yourself." : `${escapeHtml(by)} has given you a task.`}</p><div style="background:#fff;border:1px solid #CFC7BA;border-radius:4px;padding:18px;margin:0 0 20px"><h1 style="font:700 22px/1.35 Merriweather,Georgia,serif;margin:0 0 12px;overflow-wrap:anywhere">${escapeHtml(t.title)}</h1>${t.description ? `<p style="white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 14px">${escapeHtml(t.description)}</p>` : ""}${row("Priority", LEVEL[t.priority] || t.priority)}${row("Due", t.dueDate ? day(t.dueDate) : "No date set")}</div><p><a href="${PAGE}" style="display:inline-block;padding:11px 18px;border-radius:4px;font:600 15px Arial,sans-serif;text-decoration:none;color:#2E2E30;border:1px solid #FFC500;background:#FFC500">Open Wocult Intelligence</a></p><p>You will find the task under To-do in the menu.</p><p style="color:#6B665F;font-size:14px">Questions? Add a comment on the task. Replies to this email are not read.</p></div></body></html>`
  };
};

export async function mailTasks(env, { q, meta, setMeta }) {
  const from = await meta("tasks_from"), now = () => new Date().toISOString();
  if (!from) return setMeta("tasks_from", now());
  const fire = firestore(env), rows = await fire.query({ from: "todos", where: [["createdAt", "GREATER_THAN_OR_EQUAL", { _timestamp: from }]], order: ["createdAt", "ASCENDING"], limit: 10 });
  for (const t of rows) {
    const old = await q("SELECT status, tries FROM task_mail WHERE task_id = ?", t.id).first();
    if (!old || (old.status === "retry" && old.tries < TRIES)) {
      const to = String(t.assignedToEmail || "").toLowerCase(), save = (status, error = null) => q("UPDATE task_mail SET status = ?, error = ?, at = ? WHERE task_id = ?", status, error, now(), t.id).run();
      // Noted before it is sent, so a run that is cut off can never send the same task twice.
      await q("INSERT INTO task_mail (task_id, sent_to, status, tries, at) VALUES (?1, ?2, 'sending', 1, ?3) ON CONFLICT(task_id) DO UPDATE SET sent_to = ?2, status = 'sending', tries = tries + 1, at = ?3", t.id, to, now()).run();
      const person = await fire.get("staff_access", safeId(to));
      if (person?.status !== "active" || person.email !== to) await save("skipped", "Not an active member of the team.");
      else {
        const r = await env.DESK_MAIL.task({ to, ...taskEmail(t, person) }).catch(() => ({ ok: false, sure: false, error: "No answer from the mail service." }));
        await save(r.ok ? "sent" : r.sure ? "retry" : "unsure", r.ok ? null : r.error || null);
        if (!r.ok && r.sure && (old?.tries || 0) + 1 < TRIES) return;
      }
    }
    await setMeta("tasks_from", t.createdAt);
  }
}

// A task that is moved to somebody else: one email to the new person (Anshul, 29 December 2026).
// The first run only notes who has each task, so nobody is told about tasks they already had.
export async function mailMoved(env, { q, meta, setMeta }) {
  const from = await meta("tasks_moved"), now = () => new Date().toISOString(), fire = firestore(env);
  if (!from) {
    const start = now(), rows = await fire.query({ from: "todos", order: ["createdAt", "DESCENDING"], limit: 300 });
    for (const t of rows) await q("INSERT OR IGNORE INTO task_mail (task_id, sent_to, status, at) VALUES (?, ?, 'known', ?)", t.id, String(t.assignedToEmail || "").toLowerCase(), start).run();
    return setMeta("tasks_moved", start);
  }
  const rows = await fire.query({ from: "todos", where: [["updatedAt", "GREATER_THAN_OR_EQUAL", { _timestamp: from }]], order: ["updatedAt", "ASCENDING"], limit: 10 });
  for (const t of rows) {
    const to = String(t.assignedToEmail || "").toLowerCase(), old = await q("SELECT sent_to, status, tries FROM task_mail WHERE task_id = ?", t.id).first(), again = old?.status === "moving" && old.tries < TRIES;
    // No note yet means the task is new, and mailTasks tells its owner.
    if (old && !["retry", "sending"].includes(old.status) && (old.sent_to !== to || again)) {
      const save = (status, error = null) => q("UPDATE task_mail SET status = ?, error = ?, at = ? WHERE task_id = ?", status, error, now(), t.id).run();
      await q("UPDATE task_mail SET sent_to = ?, status = 'sending', tries = ?, at = ? WHERE task_id = ?", to, again && old.sent_to === to ? old.tries + 1 : 1, now(), t.id).run();
      const person = await fire.get("staff_access", safeId(to));
      if (["done", "completed"].includes(t.status)) await save("known");
      else if (person?.status !== "active" || person.email !== to) await save("skipped", "Not an active member of the team.");
      else {
        const r = await env.DESK_MAIL.task({ to, ...taskEmail(t, person, true) }).catch(() => ({ ok: false, sure: false, error: "No answer from the mail service." }));
        await save(r.ok ? "sent" : r.sure ? "moving" : "unsure", r.ok ? null : r.error || null);
        if (!r.ok && r.sure && (again ? old.tries : 0) + 1 < TRIES) return;
      }
    }
    await setMeta("tasks_moved", t.updatedAt);
  }
}
