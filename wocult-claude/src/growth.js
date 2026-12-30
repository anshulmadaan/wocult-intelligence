// The Growth page (Anshul, 29 December 2026): "How do we grow our business?" Readers on one side, partners on the other.
// The desk does the work when an editor asks: a campaign, sharper headlines, partner ideas or a pitch. Nothing leaves Wocult without the 6-digit code.
// Partners, offers and goals are private, so they live in the desk's own database and never in this public code.
import { need } from "./lib.js";
import { ADDRESS, addToOutbox, batchOf } from "./outbox.js";
import { WAITING, WALL, addJob, answerJob, clean, inDays, jobsOf, now, parse, web } from "./jobs.js";
import { TALK_HOW, saveTalkJob, talkJob } from "./talks.js";
import { UPPER_HOW, saveUpperJob, upperJob } from "./upper.js";

export const GROWTH_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS growth_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, ref TEXT NOT NULL, status TEXT NOT NULL, note TEXT, result TEXT, asked_by TEXT, claimed_at TEXT, tries INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS partners (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, field TEXT, offer TEXT, why TEXT, source_url TEXT, contact TEXT, email TEXT, email_source TEXT, stage TEXT NOT NULL, next_step TEXT, next_date TEXT, notes TEXT, pitch TEXT, added_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS sponsor_ideas (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, idea TEXT NOT NULL, reader TEXT, brands TEXT, gets TEXT, needs TEXT, first_step TEXT, proof TEXT, stage TEXT NOT NULL, added_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS growth_waiting ON growth_jobs (status, updated_at)"
];
export const STAGES = ["idea", "approach", "written", "talking", "agreed", "later", "no"];
export const STORY = /^\/(news|posts)\/([a-z0-9-]+)$/;
// The witty headline that comes with every set (Anshul, 29 December 2026). It is a real headline with wit added, and never a riddle
// (Anshul, 30 December 2026, about "Diamonds are forever, but these 70 staff got cars": no one could tell what it was about).
const COMMON = new Set("india indian indians rs us uk ai january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday".split(" "));
// Does the witty headline name what the plain ones name? Where they have a company, person or place, it needs one of them too.
export function tellsTheNews(witty, plain) {
  const list = (s) => s.replace(/[\u2018\u2019']s\b/g, "").match(/[\p{L}\p{N}][\p{L}\p{N}&.-]*/gu) || [], key = (w) => w.toLowerCase().replace(/[.-]+$/, ""), has = new Set(list(witty).map(key)), names = new Set(), words = new Set();
  for (const h of plain) for (const part of h.split(/[:?.!]\s+/)) list(part).forEach((w, n) => { const k = key(w); if (COMMON.has(k)) return; if (/^\p{Lu}/u.test(w) && (n > 0 || /^\p{Lu}{2}/u.test(w))) names.add(k); if (k.length > 3) words.add(k); });
  // A name that opens a headline looks like any other first word, so one that opens two of them counts as a name.
  const first = plain.map((h) => key(list(h)[0] || "")); for (const k of first) if (k.length > 3 && first.filter((x) => x === k).length > 1) names.add(k);
  return [...(names.size ? new Set([...names, ...first.filter((k) => k.length > 3)]) : words)].some((k) => has.has(k));
}
export const WITTY = "Start from a regular headline that tells the news, then make it witty. Never drop the news to make room for the joke. Someone who has seen nothing else must know what the story is about: name the company, person or place, say what happened, and give the main number where it matters. For a story with no company or person in it, name the subject. Weak: Diamonds are forever, but these 70 staff got cars. Better: Diamonds are forever, but Surat's HK Designs gave 70 staff cars, six of them BMWs. Good as it is: SBI wants 17,000 people. Its careers page has room for 28. Use dry wit and plain words. It must fit the story and be true: no false promise, no clickbait. The joke is never on people who are hurt, on workers, or on a real person's looks, religion, caste or background.";
const HOW = {
  headlines: `${WALL} Google shows this story often and few people click. Read the live story first. Suggest three sharper headlines, each under 60 characters, that say exactly what the reader gets and use the words people search for. Every one must be fully true to the story as written: never promise something it does not say. If the searches are from people who want something else, such as a share price, say so in problem and be honest that a new headline may not help. Add one witty headline too. ${WITTY} Then call desk_growth_save with headlines.`,
  campaign: `${WALL} Suggest one campaign for the next two weeks that brings the right readers and makes the Wocult name stick. Two people run Wocult, there is no budget for ads, and nothing may be posted from Anshul's own profile. Start from what already works in the figures given. One goal, one reader, one message, one number to watch, an end date and a first step that can be done tomorrow. Do not repeat an earlier campaign. Then call desk_growth_save with campaign.`,
  sponsors: `${WALL} Suggest up to four ideas through which a brand could be associated with Wocult and pay for it. Start from the reader, never from the advertiser: each idea must be something a modern professional would want even with the brand's name removed. A good one is a thing with a name that returns, such as a yearly planner, a series, a survey, an evening on Wocult Radio or a conversation with leaders, not an advert and not a single post. Say which kinds of brand have a real reason to be in it. Say honestly what we must have before anyone would pay. Prefer ideas two people can start with what is already published. If the editor gave a subject, keep to it. The Upper Hand newsletter takes no sponsors in its first 12 editions. No prices. Never suggest that a brand chooses, sees or changes a story. Do not repeat the ideas given. Then call desk_growth_save with sponsors.`,
  partners: `${WALL} Find up to three organisations that could pay Wocult and would be right for it. If an idea is given, find brands for that idea alone, and use its title as the offer. Use web search. For each, there must be a real reason to talk now, such as a launch, a report, a new campaign or a stated priority, with a public link. Match one offer from the list given to one real need. Leave out anyone already on the list given, any company in a crisis, and anyone Wocult is covering critically: check with a search for the company and the word Wocult. Give a contact and address only when they are published for this purpose, with the page they are on; otherwise leave them out. Prefer fewer and better. If nobody is right, say so in nothing_found. Then call desk_growth_save with partners.`,
  pitch: `${WALL} Write one short email to this partner, from Divya at Wocult, that a busy person would answer. Look up what the organisation is doing now. Say in this order: why them and why now, the one idea, what they would get, and one easy next step. Under 170 words. No price, no discount, no promise of results, no attachment mentioned. Say plainly that Wocult is new if size comes up. Sponsors never influence stories and sponsored work is always labelled: say so only if it helps. End with exactly: Thanks,\\nDivya\\nCo-founder, Wocult. Give an address only when it is published for this purpose, with the page it is on. Then call desk_growth_save with pitch.`
};
export const WORDS = { headlines: "Sharper headlines", campaign: "A campaign idea", partners: "Partner ideas", pitch: "A pitch", sponsors: "Sponsor ideas", talks: "People to talk to", invite: "An invitation", edition: "Words for The Upper Hand" };
const ALL_HOW = () => ({ ...HOW, ...TALK_HOW, ...UPPER_HOW });

const numbers = async (d) => Object.fromEntries((await d.q("SELECT key, value FROM meta WHERE key IN ('numbers:visits','numbers:searches','numbers:linkedin','numbers_hist','titles','offers','goals')").all()).results.map((r) => [r.key.replace("numbers:", ""), parse(r.value)]));
const pathOf = (url) => { try { return new URL(url).pathname; } catch { return ""; } };
export const fewClicks = (searches) => (searches?.data.pages || []).map((p) => ({ path: pathOf(p.name), clicks: p.clicks, shown: p.shown, place: p.place })).filter((p) => STORY.test(p.path) && p.shown >= 2000 && p.clicks / p.shown < 0.01).sort((a, b) => b.shown - a.shown).slice(0, 5);

export const partnersDue = async (d, today) => (await d.q("SELECT id, name, next_step, next_date FROM partners WHERE stage IN ('approach','written','talking') AND next_date IS NOT NULL AND next_date <= ? ORDER BY next_date LIMIT 5", today).all()).results;

export async function growthData(d, who) {
  const n = await numbers(d), titles = n.titles || {}, name = (p) => titles[p] || null;
  const visible = await jobsOf(d, who ? ["headlines", "campaign", "partners", "pitch", "sponsors"] : ["headlines", "campaign"]);
  const posts = (n.linkedin?.data || []).map((p) => ({ at: p.at, text: p.text, shown: p.results.impressions || 0, reactions: p.results.reactions || 0 })).sort((a, b) => b.shown - a.shown).slice(0, 5);
  const out = {
    readers: n.visits && { at: n.visits.at, week: n.visits.data.week, before: n.visits.data.before, days: n.visits.data.days || [], from: n.visits.data.from, pages: (n.visits.data.pages || []).filter((p) => STORY.test(p.name)).slice(0, 8).map((p) => ({ path: p.name, title: name(p.name), views: p.views, people: p.people })) },
    google: n.searches && { until: n.searches.data.until, week: n.searches.data.week, before: n.searches.data.before, days: n.searches.data.days || [], few: fewClicks(n.searches).map((p) => ({ ...p, title: name(p.path) })) },
    posts, hist: n.numbers_hist || [], jobs: visible, goals: n.goals
  };
  if (who) Object.assign(out, { offers: n.offers || [], ideas: (await d.q("SELECT * FROM sponsor_ideas ORDER BY id DESC LIMIT 100").all()).results, partners: (await d.q("SELECT * FROM partners ORDER BY updated_at DESC").all()).results.map((p) => ({ ...p, pitch: parse(p.pitch) })) });
  return out;
}

async function ask(d, who, kind, ref, note) {
  if (kind === "headlines") { if (!STORY.test(ref) || !fewClicks((await numbers(d)).searches).some((p) => p.path === ref)) return "That story is not on the list any more."; }
  else if (kind === "pitch") { const p = await d.q("SELECT stage FROM partners WHERE id = ?", Number(ref)).first(); if (!p || ["no", "agreed"].includes(p.stage)) return "That partner is not waiting for a pitch."; }
  else if (kind === "partners") { if (ref && !(await d.q("SELECT 1 FROM sponsor_ideas WHERE id = ? AND stage != 'no'", Number(ref)).first())) return "That idea is not on the list any more."; }
  else if (!["campaign", "sponsors"].includes(kind)) return "That did not work."; else ref = "";
  return addJob(d, who, kind, ref, note);
}

const FIELDS = { name: 80, field: 80, offer: 160, why: 600, contact: 120, next_step: 200, notes: 1500 };
async function savePartner(d, who, form) {
  const id = Number(form.get("id") || 0), v = Object.fromEntries(Object.entries(FIELDS).map(([k, max]) => [k, clean(form.get(k), max)])), stage = String(form.get("stage") || "approach"), date = String(form.get("next_date") || ""), email = clean(form.get("email"), 254), source = clean(form.get("source_url"), 600);
  if (!v.name) return "Give the name of the organisation."; if (!STAGES.includes(stage)) return "Choose where the conversation stands.";
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Choose the date from the calendar."; if (email && !ADDRESS.test(email)) return "That email address does not look right."; if (source && !web(source)) return "The link must start with https://";
  const row = [v.name, v.field, v.offer, v.why, source, v.contact, email, stage, v.next_step, date || null, v.notes];
  if (id) { const r = await d.q("UPDATE partners SET name = ?, field = ?, offer = ?, why = ?, source_url = ?, contact = ?, email = ?, stage = ?, next_step = ?, next_date = ?, notes = ?, updated_at = ? WHERE id = ?", ...row, now(), id).run(); return r.meta.changes ? "" : "That partner was not found."; }
  if (await d.q("SELECT 1 FROM partners WHERE lower(name) = lower(?)", v.name).first()) return `${v.name} is already on the list.`;
  await d.q("INSERT INTO partners (name, field, offer, why, source_url, contact, email, stage, next_step, next_date, notes, added_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ...row, who, now(), now()).run(); return "";
}
async function moveStage(d, id, stage) {
  if (!STAGES.includes(stage)) return "That did not work.";
  // Each move brings the next step with it, so nobody is forgotten. An editor can change both.
  const [step, days] = { approach: ["Prepare the pitch", 2], written: ["Follow up if there is no reply", 4], talking: ["Send the next note", 5] }[stage] || [null, 0];
  const r = await d.q("UPDATE partners SET stage = ?, next_step = ?, next_date = ?, updated_at = ? WHERE id = ? AND stage != ?", stage, step, step ? inDays(days) : null, now(), id, stage).run(); return r.meta.changes ? "" : "Nothing was changed.";
}
// Puts a pitch in the same outbox as every other outside email. It goes only when an editor gives the code on the page behind that email.
async function sendPitch(d, id, mailOut) {
  const p = await d.q("SELECT * FROM partners WHERE id = ?", id).first(), pitch = parse(p?.pitch); if (!pitch) return "There is no pitch to send yet.";
  if (!ADDRESS.test(String(p.email || ""))) return "Add the person's email address first. Use one that is published or that they gave you.";
  let batch; try { batch = await addToOutbox(d.db, [{ firm: p.name, to: [p.email], subject: pitch.subject, body: pitch.body }]); } catch (e) { return String(e.message || "That did not work.").slice(0, 200); }
  await mailOut(batch, await batchOf(d.db, batch)); await d.q("UPDATE partners SET next_step = 'Read the email and give your code to send it', next_date = ?, updated_at = ? WHERE id = ?", inDays(0), now(), id).run(); return "";
}
export async function growthAction(d, who, form, mailOut) {
  const id = Number(form.get("id") || 0);
  switch (form.get("do")) {
    case "ask": return ask(d, who, String(form.get("kind")), String(form.get("ref") || ""), clean(form.get("note"), 400));
    case "answer": return answerJob(d, id, String(form.get("reply")));
    case "idea": { const stage = String(form.get("stage")); if (!["new", "like", "no"].includes(stage)) return "That did not work."; const r = await d.q("UPDATE sponsor_ideas SET stage = ?, updated_at = ? WHERE id = ?", stage, now(), id).run(); return r.meta.changes ? "" : "That idea was not found."; }
    case "save": return savePartner(d, who, form);
    case "stage": return moveStage(d, id, String(form.get("stage")));
    case "send": return sendPitch(d, id, mailOut);
    default: return "That did not work.";
  }
}

// Hands the next marketing job to a run, with everything it needs.
export async function takeJob(d, ago) {
  const t = now(), j = await d.q(`UPDATE growth_jobs SET claimed_at = ?, tries = tries + 1 WHERE id = (SELECT id FROM growth_jobs WHERE ${WAITING} ORDER BY updated_at LIMIT 1) RETURNING *`, t, ago(45)).first(); if (!j) return null;
  const n = await numbers(d), base = { growth_job: j.id, claim: t, wanted: `marketing desk: ${WORDS[j.kind].toLowerCase()}`, kind: j.kind, how: ALL_HOW()[j.kind] };
  if (["talks", "invite"].includes(j.kind)) return { ...base, ...(await talkJob(d, j, n)) };
  if (j.kind === "edition") return { ...base, ...(await upperJob(d, j, n)) };
  if (j.kind === "headlines") { const p = fewClicks(n.searches).find((x) => x.path === j.ref); return { ...base, live_url: `https://www.wocult.com${j.ref}`, headline_now: n.titles?.[j.ref], on_google_in_28_days: p && { shown: p.shown, clicks: p.clicks, average_place: p.place }, searches_that_find_us: n.searches?.data.words }; }
  const figures = { people_last_7_days: n.visits?.data.week, people_7_days_before: n.visits?.data.before, where_views_come_from: n.visits?.data.from, most_read: (n.visits?.data.pages || []).slice(0, 10).map((p) => ({ ...p, title: n.titles?.[p.name] })), searches_that_find_us: n.searches?.data.words, linkedin_posts: n.linkedin?.data, goals: n.goals };
  if (j.kind === "campaign") { const { results } = await d.q("SELECT status, result FROM growth_jobs WHERE kind = 'campaign' AND result IS NOT NULL ORDER BY id DESC LIMIT 12").all(); return { ...base, figures, earlier_campaigns: results.map((r) => ({ title: parse(r.result)?.title, turned_down: r.status === "no" })) }; }
  if (j.kind === "sponsors") { const { results } = await d.q("SELECT title, stage FROM sponsor_ideas ORDER BY id DESC LIMIT 60").all(); return { ...base, the_editor_asked_for: j.note || "nothing special: your best ideas", figures, ideas_so_far: results.map((x) => `${x.title}${x.stage === "no" ? " (turned down)" : x.stage === "like" ? " (the editors like this one)" : ""}`) }; }
  const { results: had } = await d.q("SELECT name, stage FROM partners").all(), idea = j.kind === "partners" && j.ref ? await d.q("SELECT title, idea, reader, brands, gets, needs FROM sponsor_ideas WHERE id = ?", Number(j.ref)).first() : null;
  if (j.kind === "partners") return { ...base, ...(idea && { idea }), offers_in_order: n.offers, already_on_the_list: had.map((p) => `${p.name}${p.stage === "no" ? " (not right for us)" : ""}`) };
  const { pitch, ...p } = await d.q("SELECT * FROM partners WHERE id = ?", Number(j.ref)).first(); return { ...base, partner: p, last_pitch: parse(pitch) };
}
export const jobsLeft = (d, a, b, c) => d.q(`SELECT 1 FROM growth_jobs WHERE ${WAITING} AND updated_at < ? AND updated_at > ? LIMIT 1`, a, b, c).first();

export async function saveJob(d, a) {
  const j = await d.q("SELECT * FROM growth_jobs WHERE id = ?", a.growth_job).first(); need(j && j.status === "requested" && j.claimed_at === a.claim, "This job is not waiting for you. Call desk_queue again.");
  const given = a.nothing_found ? { nothing_found: a.nothing_found } : a[j.kind]; need(given, `This job needs ${j.kind}, or nothing_found.`); need(!/\u2014/.test(JSON.stringify(given)), "There is an em dash. Rewrite it.");
  let status = "ready";
  if (!a.nothing_found && j.kind === "partners") {
    for (const p of given) if (!(await d.q("SELECT 1 FROM partners WHERE lower(name) = lower(?)", p.name).first())) await d.q("INSERT INTO partners (name, field, offer, why, source_url, contact, email, email_source, stage, added_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'idea', 'claude', ?, ?)", p.name, p.field, p.offer, p.why_now, p.source_url, p.contact || "", p.email || "", p.email_source || "", now(), now()).run();
    status = "used";
  }
  if (!a.nothing_found && j.kind === "pitch") {
    need(/Thanks,\nDivya\nCo-founder, Wocult$/.test(given.body.trim()), "End the pitch with exactly: Thanks,\\nDivya\\nCo-founder, Wocult"); need(!/\[[^\]]{2,40}\]/.test(given.body), "There is still a bracket to fill in.");
    await d.q("UPDATE partners SET pitch = ?, email = CASE WHEN coalesce(email,'') = '' THEN ? ELSE email END, email_source = CASE WHEN coalesce(email_source,'') = '' THEN ? ELSE email_source END, next_step = 'Read the pitch', next_date = ?, updated_at = ? WHERE id = ?", JSON.stringify({ subject: given.subject, body: given.body.trim(), at: now() }), given.email || "", given.email_source || "", inDays(0), now(), Number(j.ref)).run();
    status = "used";
  }
  if (!a.nothing_found && j.kind === "sponsors") {
    for (const x of given) if (!(await d.q("SELECT 1 FROM sponsor_ideas WHERE lower(title) = lower(?)", x.title).first())) await d.q("INSERT INTO sponsor_ideas (title, idea, reader, brands, gets, needs, first_step, stage, added_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'new', 'claude', ?, ?)", x.title, x.idea, x.reader, x.brands, x.gets, x.needs, x.first_step, now(), now()).run();
    status = "used";
  }
  if (!a.nothing_found && ["talks", "invite"].includes(j.kind)) status = await saveTalkJob(d, j, given);
  if (!a.nothing_found && j.kind === "edition") status = await saveUpperJob(d, j, given);
  await d.q("UPDATE growth_jobs SET status = ?, result = ?, updated_at = ? WHERE id = ?", status, JSON.stringify(given), now(), j.id).run();
  return { kind: j.kind, title: WORDS[j.kind], where: j.kind === "edition" ? "The Upper Hand" : ["talks", "invite"].includes(j.kind) ? "Stories, then Conversations," : "Growth", who: j.asked_by, found: !a.nothing_found };
}

// Headlines for the stories on the page, from our own website, a few each minute until all are known.
export async function fillTitles(env, d) {
  if (!(await d.meta("titles_due"))) return;
  const n = await numbers(d), had = n.titles || {}, want = [...new Set([...(n.visits?.data.pages || []).map((p) => p.name), ...fewClicks(n.searches).map((p) => p.path)])].filter((p) => STORY.test(p) && !(p in had)).slice(0, 6);
  if (!want.length) return d.q("DELETE FROM meta WHERE key = 'titles_due'").run();
  for (const p of want) { const [, list, slug] = STORY.exec(p); had[p] = await titleOf(env, list, slug).catch(() => null); }
  await d.setMeta("titles", JSON.stringify(Object.fromEntries(Object.entries(had).slice(-300))));
}
export async function titleOf(env, list, slug) {
  const r = await fetch(`https://api.webflow.com/v2/collections/${list === "news" ? env.WEBFLOW_NEWS_COLLECTION_ID : env.WEBFLOW_POSTS_COLLECTION_ID}/items?slug=${slug}&limit=1`, { headers: { Authorization: `Bearer ${String(env.WEBFLOW_TOKEN).trim()}` } });
  const item = r.ok && (await r.json()).items?.find((i) => i.fieldData?.slug === slug); return item?.fieldData.name ? String(item.fieldData.name).slice(0, 200) : null;
}
