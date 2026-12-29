// The desk learns from being late (Anshul, 28 December 2026: "this kind of delay for that kind of news should not happen again").
// 1. Every story we send is timed against the moment a second newsroom's report was already in our own system.
// 2. If we were late, plain code finds where the time went and tells both editors in the same email.
// 3. The editors are asked whether that kind of news matters enough to get early (early.js). Only after a yes must the next scan fix it, for that KIND of news, not that one story. A fix is a kind of news the alert watches from then on,
//    and it counts only if it would have caught the late story and does not match half the day's headlines.
// 4. If the same kind is late again, the alert stops waiting for a second newsroom.
import { need } from "./lib.js";
import { approved, approveKind } from "./early.js";
import { fromShelf } from "./shelf.js";
import { alike, group, mediaItems, offTopic, weights } from "./radar.js";

export const DELAY_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS kinds (id INTEGER PRIMARY KEY AUTOINCREMENT, label TEXT NOT NULL UNIQUE, about TEXT NOT NULL, event TEXT NOT NULL, newsrooms INTEGER NOT NULL DEFAULT 2, why TEXT NOT NULL, starts_at TEXT, story_id INTEGER, added_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1)",
  "CREATE TABLE IF NOT EXISTS delays (story_id INTEGER PRIMARY KEY, title TEXT NOT NULL, hours REAL NOT NULL, had_it_at TEXT, cause TEXT NOT NULL, detail TEXT NOT NULL, kind_id INTEGER, status TEXT NOT NULL, fix TEXT, at TEXT NOT NULL, fixed_at TEXT)"
];
const HOUR = 3600000, LATE = 3, RACE = 120, now = () => new Date().toISOString(), ago = (h) => new Date(Date.now() - h * HOUR).toISOString();
// Share tips and daily price lists carry the same names and are never the story.
const NOISE = /shares? (price|jump|rall|rocket|surge|slip|fall|gain|in focus|to buy)|stocks? (to|in|market)|\bsensex\b|\bnifty\b|technical chart|target price|multibagger|(gold|silver) (rate|price)|answer key|horoscope|quote of the day/i;
const START = [
  ["A bank, airline or big employer changes hands", ["bank", "airline", "air india", "spicejet", "insurance", "insurer", "hospital", "telecom", "vodafone", "airtel", "infosys", "wipro", "tcs", "hcltech", "tech mahindra", "cognizant", "flipkart", "swiggy", "zomato", "paytm"], ["acquir", "acquisition", "takeover", "take over", "majority", "controlling", "merger", "merge", "open offer", "stake"]],
  ["A bank, payment app or network is hacked or goes down", ["bank", "upi", "paytm", "phonepe", "gpay", "google pay", "jio", "airtel", "aadhaar", "digilocker", "epfo", "irctc", "credit card", "insurer"], ["cyber", "hack", "breach", "outage", "suspend", "ransomware", "data leak", "services hit", "goes down"]],
  ["Loans, deposits and what they cost", ["rbi", "repo", "emi", "home loan", "personal loan", "loan app", "fixed deposit", "fd rate", "epf", "ppf", "credit card", "upi"], ["rate cut", "rate hike", "cuts", "hikes", "new rule", "rules", "charge", "fee", "complaint", "penalty", "bars", "bans"]],
  ["Flights, trains and roads stop", ["flight", "airport", "airline", "indigo", "train", "railway", "highway", "expressway", "metro"], ["cancel", "disrupt", "delay", "stranded", "suspend", "shut", "closed", "halt", "strike"]],
  ["Homes, rents and prices", ["housing", "home sales", "homes", "flats", "rent", "property price", "anarock", "knight frank"], ["sales", "unsold", "rise", "fall", "drop", "record", "slump", "costlier"]]
];
const why = "Set on 28 December 2026, after Yes Bank reached the editors 21 hours after our own reader had it. The alert knew only stories about staff.";
export async function startKinds(db) {
  if (await db.prepare("SELECT 1 FROM meta WHERE key = 'kinds_ready'").first()) return;
  await db.batch([...START.map(([label, about, event]) => db.prepare("INSERT OR IGNORE INTO kinds (label, about, event, newsrooms, why, added_at) VALUES (?, ?, ?, 2, ?, ?)").bind(label, JSON.stringify(about), JSON.stringify(event), why, now())), db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('kinds_ready', ?)").bind(now())]);
}
const rx = (list) => new RegExp(`(?<![a-z0-9])(${list.map((w) => w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")).join("|")})`, "i");
const ready = (k) => { const a = rx(k.about), e = rx(k.event); return { ...k, fits: (t) => a.test(t) && e.test(t) && !NOISE.test(t) }; };
export const kinds = async (db) => (await db.prepare("SELECT * FROM kinds WHERE active = 1 ORDER BY id").all()).results.map((k) => ready({ ...k, about: JSON.parse(k.about), event: JSON.parse(k.event) }));
const stoppedKinds = async (db) => (await db.prepare("SELECT * FROM kinds WHERE active = 0").all()).results.map((k) => ready({ ...k, about: JSON.parse(k.about), event: JSON.parse(k.event) }));
// Which watched kind a group of headlines belongs to, if enough newsrooms have it.
export const kindOf = (g, list) => offTopic(g) ? null : list.find((k) => { const hits = g.items.filter((i) => k.fits(i.title)); return hits.length * 3 >= g.items.length && g.outlets.length >= k.newsrooms; }) || null;
// When this many newsrooms' reports were in our own system.
const seenAt = (i) => (i.found_at && !i.first && i.found_at > i.at ? i.found_at : i.at);
export function hadIt(items, newsrooms = 2) { const first = new Map(); for (const i of items) { const t = seenAt(i), o = i.outlet; if (!first.has(o) || t < first.get(o)) first.set(o, t); } return [...first.values()].sort()[newsrooms - 1] || null; }

// What the watched kinds would have raised in the last days. Used to test a new kind, and to check the list by hand.
export async function replay(db, list, hours = 72) {
  const items = await mediaItems(db, hours);
  return group(items, weights(items.map((i) => i.title))).map((g) => ({ g, kind: kindOf(g, list) })).filter((x) => x.kind).map(({ g, kind }) => ({ kind: kind.label, title: g.items.find((i) => kind.fits(i.title)).title, newsrooms: g.outlets.length, had_it: hadIt(g.items, kind.newsrooms) }));
}

// Times one story we have just sent. Returns the delay, or null when we were in time or it was never breaking news.
async function timeOne(db, s, media, list) {
  const cover = JSON.parse(s.coverage || "[]").filter((c) => String(c.published).length > 10).sort((a, b) => Date.parse(a.published) - Date.parse(b.published)), sent = Date.parse(s.created_at);
  if (cover.length < 2 || s.section === "Unwind") return null;
  // A story that first ran more than five days ago was not a race. We chose it for its angle. (Three days was too short: Yes Bank began three days before we sent it.)
  const second = Date.parse(cover[1].published), hours = Math.round((sent - second) / HOUR * 10) / 10; if (hours < LATE || sent - Date.parse(cover[0].published) > RACE * HOUR) return null;
  const { shelf, idf } = await media(), urls = new Set(cover.map((c) => c.url)), heads = cover.map((c) => c.headline || "").filter(Boolean);
  const mine = shelf.filter((r) => seenAt(r) < s.created_at && (urls.has(r.url) || heads.some((h) => alike(h, r.title, idf) >= 0.45))), had = hadIt(mine), one = hadIt(mine, 1), match = list.find((k) => k.added_at < (had || s.created_at) && mine.some((r) => k.fits(r.title)));
  const wait = had ? Math.round((sent - Date.parse(had)) / HOUR * 10) / 10 : 0, slow = had ? Math.round((Date.parse(had) - second) / HOUR * 10) / 10 : 0;
  const [cause, detail] = match ? ["repeat", `The desk was already watching for "${match.label}" and was still late.`]
    : !had ? ["not_read", one ? "Only one of these newsrooms' reports was in the feeds we read, so nothing told the desk it was spreading." : "None of these reports was in the feeds we read."]
    : slow > wait ? ["slow_reader", `Our reader picked it up ${slow} hours after it was published.`]
    : ["not_raised", `Two newsrooms' reports were in our own system ${wait} hours before we told you. The alert was not watching for this kind of news.`];
  const agreed = match && await approved(db, match);
  // An editor has already said that this kind can come late.
  const stopped = !match && (await stoppedKinds(db)).some((k) => heads.some((h) => k.fits(h)));
  let fix = null; if (agreed && match.newsrooms > 1) { await db.prepare("UPDATE kinds SET newsrooms = 1 WHERE id = ?").bind(match.id).run(); fix = `From now on the desk tells you about "${match.label}" as soon as one newsroom has it.`; }
  const row = { story_id: s.id, title: s.title, hours, had_it_at: had, cause, detail, kind_id: match?.id || null, status: fix ? "fixed" : stopped ? "declined" : agreed ? "open" : "asked", fix, at: now() };
  const r = await db.prepare("INSERT OR IGNORE INTO delays (story_id, title, hours, had_it_at, cause, detail, kind_id, status, fix, at, fixed_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)").bind(row.story_id, row.title, hours, had, cause, detail, row.kind_id, row.status, fix, row.at, fix ? row.at : null).run();
  return r.meta.changes && row.status !== "declined" ? row : null;
}
export async function timeStories(db, stories) {
  let kept; const media = async () => kept || (kept = await (async () => { const since = ago(RACE + 12), shelf = (await fromShelf(db, ["media", "local"], since)).filter((r) => r.at > since).map((r) => ({ ...r, outlet: r.outlet.split(":")[0].replace(/ Profit$/, "") })); return { shelf, idf: weights(shelf.map((r) => r.title)) }; })());
  const list = await kinds(db), out = []; for (const s of stories) { const row = await timeOne(db, s, media, list); if (row) out.push(row); } return out;
}
export const openDelays = async (db, limit = 3) => (await db.prepare("SELECT d.*, s.coverage, e.note FROM delays d JOIN stories s ON s.id = d.story_id LEFT JOIN early e ON e.key = 'story:' || d.story_id WHERE d.status = 'open' ORDER BY d.cause = 'reported' DESC, d.hours DESC LIMIT ?").bind(limit).all()).results.map((d) => ({ story_id: d.story_id, title: d.title, hours_late: d.hours, why: d.detail, ...(d.note && { the_editor_wants: d.note }), headlines: JSON.parse(d.coverage || "[]").map((c) => `${c.outlet}: ${c.headline || c.url}`) }));

// Saves what a scan changed because of a delay. The desk checks the change itself.
export async function fixDelay(db, f) {
  const d = await db.prepare("SELECT d.*, s.coverage FROM delays d JOIN stories s ON s.id = d.story_id WHERE d.story_id = ?").bind(f.story_id).first();
  need(d, `Story ${f.story_id} has no delay on record.`); need(!["asked", "declined"].includes(d.status), `No editor has asked to get this kind of news early (story ${f.story_id}), so leave it out.`); if (d.status !== "open") return d.fix;
  let fix;
  if (f.kind) {
    const k = ready({ ...f.kind, newsrooms: 2 }), heads = JSON.parse(d.coverage || "[]").map((c) => c.headline || "");
    need(heads.some((h) => k.fits(h)) || k.fits(d.title), `These words would not have caught story ${f.story_id} itself. Its headlines: ${heads.join(" / ")}. A headline must hold one word from about and one from event.`);
    const old = (await kinds(db)).find((x) => x.label.toLowerCase() === f.kind.label.toLowerCase()), caught = await replay(db, [k]);
    need(caught.length <= 12, `Too wide: it would have raised ${caught.length} stories in three days, such as ${caught.slice(-4).map((c) => `"${c.title}"`).join(", ")}. Use more exact words.`);
    if (old) await db.prepare("UPDATE kinds SET about = ?, event = ?, starts_at = ? WHERE id = ?").bind(JSON.stringify([...new Set([...old.about, ...f.kind.about])]), JSON.stringify([...new Set([...old.event, ...f.kind.event])]), f.starts_at, old.id).run();
    else await db.prepare("INSERT INTO kinds (label, about, event, newsrooms, why, starts_at, story_id, added_at) VALUES (?1,?2,?3,2,?4,?5,?6,?7) ON CONFLICT(label) DO UPDATE SET about = ?2, event = ?3, why = ?4, starts_at = ?5, story_id = ?6, active = 1").bind(f.kind.label, JSON.stringify(f.kind.about), JSON.stringify(f.kind.event), `Story ${d.story_id} was ${d.hours} hours late: ${d.title}`.slice(0, 300), f.starts_at, d.story_id, now()).run();
    const kept = await db.prepare("SELECT id FROM kinds WHERE lower(label) = lower(?)").bind(f.kind.label).first(); if (kept) await approveKind(db, kept.id, (await db.prepare("SELECT who FROM early WHERE key = ?").bind(`story:${f.story_id}`).first())?.who || "report");
    fix = `The desk now watches for "${f.kind.label}" and tells you when a second newsroom has it. ${f.starts_at}`;
  } else { need(f.other_fix, "Give either kind or other_fix."); fix = `${f.other_fix} ${f.starts_at}`; }
  await db.prepare("UPDATE delays SET status = 'fixed', fix = ?, fixed_at = ? WHERE story_id = ?").bind(fix, now(), f.story_id).run();
  return fix;
}
// Delays fixed since the last ideas email, so the editors hear what changed once.
export async function newsOfFixes(db) {
  const { results } = await db.prepare("SELECT * FROM delays WHERE status = 'fixed' AND kind_id IS NULL ORDER BY hours DESC LIMIT 6").all();
  if (results.length) await db.prepare(`UPDATE delays SET status = 'told' WHERE story_id IN (${results.map(() => "?").join(",")})`).bind(...results.map((r) => r.story_id)).run();
  return results;
}
// Is the gap getting smaller? Hours from the second newsroom to our email, for news that was a race.
export async function gap(db, from, to) {
  const { results } = await db.prepare("SELECT coverage, created_at, section FROM stories WHERE created_at > ? AND created_at <= ?").bind(from, to).all(), all = [];
  for (const s of results) { const c = JSON.parse(s.coverage || "[]").filter((x) => String(x.published).length > 10).map((x) => Date.parse(x.published)).sort((a, b) => a - b), t = Date.parse(s.created_at); if (c.length > 1 && s.section !== "Unwind" && t - c[0] < RACE * HOUR) all.push(Math.max(0, (t - c[1]) / HOUR)); }
  all.sort((a, b) => a - b); const late = (await db.prepare("SELECT count(*) AS n, coalesce(sum(cause = 'repeat'), 0) AS again FROM delays WHERE at > ? AND at <= ?").bind(from, to).first());
  return { stories: all.length, typical: all.length ? Math.round(all[Math.floor(all.length / 2)] * 10) / 10 : null, late: late.n, again: late.again };
}
