// Conversations (Anshul, 29 December 2026): people worth talking to, chief executives included, and where each approach stands.
// Most arrive by themselves: every scan names people under its story ideas (step 16 of the method). Editors can add their own or ask for more.
// An invitation is editorial. It never carries a sales message, and it leaves only with the 6-digit code.
import { need } from "./lib.js";
import { ADDRESS, addToOutbox, batchOf } from "./outbox.js";
import { WALL, addJob, answerJob, clean, inDays, jobsOf, now, parse, web } from "./jobs.js";

export const TALK_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS talks (id INTEGER PRIMARY KEY AUTOINCREMENT, mark TEXT UNIQUE NOT NULL, story_id INTEGER, name TEXT NOT NULL, role TEXT, organisation TEXT, format TEXT, subject TEXT, why TEXT, question TEXT, email TEXT, email_source TEXT, source_url TEXT, stage TEXT NOT NULL, next_step TEXT, next_date TEXT, notes TEXT, invite TEXT, added_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
];
export const TALK_STAGES = ["suggested", "approach", "invited", "yes", "done", "later", "no"];
export const FORMATS = ["written interview", "video interview", "podcast conversation", "round table", "byline", "expert comment"];
export const LEADER = /\b(ceo|cfo|coo|cto|chro|chief|founder|co-founder|chair(man|woman|person)?|managing director|president|secretary|governor|director general|vice[- ]chancellor|partner)\b/i;
const FROM_JOB = { written: "written interview" };
const markOf = (story, name, org) => `${story || "x"}:${`${name}|${org || ""}`.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, " ").trim()}`.slice(0, 240);

const insert = (d, x) => d.q("INSERT INTO talks (mark, story_id, name, role, organisation, format, subject, why, question, email, email_source, source_url, stage, next_step, next_date, notes, added_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(mark) DO NOTHING",
  markOf(x.story_id, x.name, x.organisation), x.story_id || null, x.name, x.role || "", x.organisation || "", x.format || "", x.subject || "", x.why || "", x.question || "", x.email || "", x.email_source || "", x.source_url || "", x.stage, x.next_step || null, x.next_date || null, x.notes || "", x.added_by, now(), now());
// Brings in the people named under story ideas since the last look.
async function gather(d) {
  const last = Number((await d.meta("talks_from")) || 0), { results } = await d.q("SELECT id, title, talk FROM stories WHERE id > ? AND talk IS NOT NULL ORDER BY id LIMIT 60", last).all(); if (!results.length) return;
  for (const s of results) for (const p of parse(s.talk) || []) await insert(d, { story_id: s.id, name: clean(p.name, 80), role: clean(p.role, 120), organisation: clean(p.organisation, 160), format: FROM_JOB[p.format] || clean(p.format, 40), subject: s.title, why: clean(p.why, 600), question: clean(p.question, 400), email: p.email || p.comms_email || "", email_source: p.email ? p.email_page : p.comms_page, stage: "suggested", added_by: "scan" }).run();
  await d.setMeta("talks_from", results.at(-1).id);
}
export const talksDue = async (d, today) => (await d.q("SELECT id, name, next_step, next_date FROM talks WHERE stage IN ('approach','invited','yes') AND next_date IS NOT NULL AND next_date <= ? ORDER BY next_date LIMIT 5", today).all()).results;
export async function talksData(d, who) {
  await gather(d);
  const { results } = await d.q("SELECT t.*, s.live_url, s.status AS story_status FROM talks t LEFT JOIN stories s ON s.id = t.story_id ORDER BY t.updated_at DESC, t.id DESC LIMIT 400").all();
  // Harvi and other staff see who and why. Addresses, notes and invitations are for the two editors.
  return { formats: FORMATS, jobs: who ? await jobsOf(d, ["talks", "invite"]) : [], people: results.map(({ mark, invite, ...t }) => ({ ...t, leader: LEADER.test(t.role || ""), ...(who ? { invite: parse(invite) } : { email: "", email_source: "", notes: "", next_step: "" }) })) };
}

const FIELDS = { name: 80, role: 120, organisation: 160, subject: 200, why: 600, question: 400, next_step: 200, notes: 1500 };
export async function talkAction(d, who, form, mailOut) {
  const id = Number(form.get("id") || 0), one = () => d.q("SELECT * FROM talks WHERE id = ?", id).first();
  switch (form.get("do")) {
    case "ask": { const kind = String(form.get("kind")); if (!["talks", "invite"].includes(kind)) return "That did not work.";
      if (kind === "invite") { const t = await one(); if (!t || ["done", "no"].includes(t.stage)) return "This person is not waiting for an invitation."; }
      return addJob(d, who, kind, kind === "invite" ? id : "", clean(form.get("note"), 400)); }
    case "answer": return answerJob(d, id, String(form.get("reply")));
    case "stage": {
      const stage = String(form.get("stage")); if (!TALK_STAGES.includes(stage)) return "That did not work.";
      const [step, days] = { approach: ["Write the invitation", 1], invited: ["Follow up if there is no reply", 4], yes: ["Agree the questions and a date", 2] }[stage] || [null, 0];
      const r = await d.q("UPDATE talks SET stage = ?, next_step = ?, next_date = ?, updated_at = ? WHERE id = ? AND stage != ?", stage, step, step ? inDays(days) : null, now(), id, stage).run(); return r.meta.changes ? "" : "Nothing was changed."; }
    case "save": {
      const v = Object.fromEntries(Object.entries(FIELDS).map(([k, max]) => [k, clean(form.get(k), max)])), format = String(form.get("format") || ""), date = String(form.get("next_date") || ""), email = clean(form.get("email"), 254);
      if (!v.name) return "Give the person's name."; if (!FORMATS.includes(format)) return "Choose what kind of conversation it is."; if (email && !ADDRESS.test(email)) return "That email address does not look right."; if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Choose the date from the calendar.";
      if (id) { const r = await d.q("UPDATE talks SET name = ?, role = ?, organisation = ?, subject = ?, why = ?, question = ?, next_step = ?, notes = ?, format = ?, email = ?, next_date = ?, updated_at = ? WHERE id = ?", ...Object.keys(FIELDS).map((k) => v[k]), format, email, date || null, now(), id).run(); return r.meta.changes ? "" : "That person was not found."; }
      const r = await insert(d, { ...v, format, email, next_date: date, stage: "approach", added_by: who, next_step: v.next_step || "Write the invitation" }).run(); return r.meta.changes ? "" : `${v.name} is already on the list.`; }
    case "send": {
      const t = await one(), m = parse(t?.invite); if (!m) return "There is no invitation to send yet."; if (!ADDRESS.test(String(t.email || ""))) return "Add the person's email address first. Use one that is published or that they gave you.";
      let batch; try { batch = await addToOutbox(d.db, [{ firm: t.organisation || t.name, to: [t.email], subject: m.subject, body: m.body }]); } catch (e) { return String(e.message || "That did not work.").slice(0, 200); }
      await mailOut(batch, await batchOf(d.db, batch)); await d.q("UPDATE talks SET next_step = 'Read the email and give your code to send it', next_date = ?, updated_at = ? WHERE id = ?", inDays(0), now(), id).run(); return ""; }
    default: return "That did not work.";
  }
}

const EDITORIAL = `${WALL} This job is editorial. Never mention sponsorship, partnership, advertising or anything paid. Never approach the leaders of a company in a crisis, or someone we are covering critically.`;
export const TALK_HOW = {
  talks: `${EDITORIAL} Find up to four people our readers would want to hear from, and who have a real reason to say yes now: a new report, a book, a new job, a public talk, a product launch, a stand they have just taken, or a story of ours in their field. At least two must lead an organisation, such as a founder, a chief executive or a chief people officer. If the editor gave a subject or a name, keep to it. For each one, think what only this person can tell a reader, and choose the format they are most likely to accept: a busy leader will answer five written questions sooner than sit for a video. Use web search and give the link that shows the reason. Give an email address only when it is published for this purpose, with the page it is on. Leave out anyone already on the list given. Then call desk_growth_save with talks.`,
  invite: `${EDITORIAL} Write one short invitation to this person, from Divya at Wocult. Read what they have said or done lately. Say in this order: why them and why now, with one exact detail that shows we have read their work; what we would like, how long it takes and that they can answer in their own time where that is true; the opening question; and one easy next step. Under 150 words. Never promise a date, a reach or approval of the text: they may check their own quotes. If Wocult is new to them, say in one line what we are. End with exactly: Thanks,\\nDivya\\nCo-founder, Wocult. Also give five questions we would ask, sharp and open, none that can be answered with yes or no. Then call desk_growth_save with invite.`
};
export async function talkJob(d, j, n) {
  if (j.kind === "talks") { const { results } = await d.q("SELECT name, organisation, stage FROM talks ORDER BY id DESC LIMIT 200").all(); return { the_editor_asked_for: j.note || "nothing special: your best choices", formats: FORMATS, already_on_the_list: results.map((t) => `${t.name}, ${t.organisation}${t.stage === "no" ? " (not right for us)" : ""}`), most_read_now: (n.visits?.data.pages || []).slice(0, 8).map((p) => n.titles?.[p.name]).filter(Boolean) }; }
  const { invite, mark, ...t } = await d.q("SELECT * FROM talks WHERE id = ?", Number(j.ref)).first(); return { person: t, last_invitation: parse(invite), what_the_editor_said: j.note };
}
export async function saveTalkJob(d, j, given) {
  if (j.kind === "talks") { for (const p of given) await insert(d, { ...p, subject: p.subject, why: p.why_now, stage: "suggested", added_by: "claude" }).run(); return "used"; }
  need(/Thanks,\nDivya\nCo-founder, Wocult$/.test(given.body.trim()), "End the invitation with exactly: Thanks,\\nDivya\\nCo-founder, Wocult"); need(!/\[[^\]]{2,40}\]/.test(given.body), "There is still a bracket to fill in.");
  await d.q("UPDATE talks SET invite = ?, email = CASE WHEN coalesce(email,'') = '' THEN ? ELSE email END, email_source = CASE WHEN coalesce(email_source,'') = '' THEN ? ELSE email_source END, next_step = 'Read the invitation', next_date = ?, updated_at = ? WHERE id = ?", JSON.stringify({ subject: given.subject, body: given.body.trim(), questions: given.questions, at: now() }), given.email || "", given.email_source || "", inDays(0), now(), Number(j.ref)).run();
  return "used";
}
