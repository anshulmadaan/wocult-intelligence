// The editors' own say on delays (Anshul, 29 December 2026): Delayed and Super delayed buttons on every alert.
// It also finds when a story really began, so that an old story is never called breaking news.
import { alike, weights } from "./radar.js";
import { fromShelf } from "./shelf.js";
import { approveKind } from "./early.js";
import { kinds } from "./delays.js";

const HOUR = 3600000, now = () => new Date().toISOString(), ago = (h) => new Date(Date.now() - h * HOUR).toISOString();
export const LEVELS = { late: "Delayed", very: "Super delayed", keen: "Interesting but delayed" };
export const OLD = 24, LATE = 12;

// The first report of this story in five days of headlines. A second newsroom, or a new version of an old report, does not make a story new.
export async function firstReport(db, heads, { near = 0.65, before = now() } = {}) {
  const rows = (await fromShelf(db, ["media", "local"], ago(120))).filter((r) => r.at < before), idf = weights(rows.map((r) => r.title));
  let first = null; for (const r of rows) if ((!first || r.at < first.at) && heads.some((h) => alike(h, r.title, idf) >= near)) first = r;
  return first && { outlet: first.outlet, title: first.title, url: first.url, at: first.at };
}
// Stories the alert held back because their first report was over a day old. Every scan is given them, so nothing is lost.
export const heldBack = async (db) => (await db.prepare("SELECT title, first_at, urls FROM radar WHERE kind = 'old' AND at > ? ORDER BY id DESC LIMIT 20").bind(ago(48)).all()).results.map((r) => ({ title: r.title, first_at: r.first_at, urls: JSON.parse(r.urls || "[]").slice(0, 3) }));
export const hoursOld = (at, till = Date.now()) => Math.max(0, Math.round((till - Date.parse(at)) / HOUR * 10) / 10);

// Saves one editor's report. It goes to the top of what the next scan must fix, and that scan cannot finish without a fix.
export async function reportLate(db, s, name, level, note = "", quick = false) {
  const cover = JSON.parse(s.coverage || "[]"), heads = [s.title, ...cover.map((c) => c.headline)].filter(Boolean), sent = Date.parse(s.created_at);
  const times = cover.map((c) => c.published).filter((x) => String(x).length > 10).sort((a, b) => Date.parse(a) - Date.parse(b)), found = quick ? null : await firstReport(db, heads, { before: s.created_at }).catch(() => null);
  const at = [found?.at, times[0]].filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0], hours = at ? hoursOld(at, sent) : 0;
  // A kind of news we already watch, and an editor calls late, no longer waits for a second newsroom (method, step 12).
  const match = (await kinds(db)).find((k) => k.newsrooms > 1 && heads.some((h) => k.fits(h))); if (match) { await db.prepare("UPDATE kinds SET newsrooms = 1 WHERE id = ?").bind(match.id).run(); await approveKind(db, match.id, name); }
  const changed = match ? `From now on the desk tells you about "${match.label}" as soon as one newsroom has it.` : "";
  const detail = `${name} marked this story "${LEVELS[level]}".${level === "keen" ? " Our readers want this kind of story, so look for the next ones early, before other newsrooms have them." : ""}${at ? ` The first report we can find was ${hours} hours before we sent it${found && found.at === at ? `, in ${found.outlet}` : ""}.` : ""}${changed ? ` ${changed}` : ""}${note ? ` ${name} wrote: ${note}` : ""}`;
  await db.prepare("INSERT INTO delays (story_id, title, hours, had_it_at, cause, detail, status, at) VALUES (?1,?2,?3,?4,'reported',?5,'open',?6) ON CONFLICT(story_id) DO UPDATE SET hours = max(hours, ?3), cause = 'reported', detail = ?5, status = 'open', fix = NULL, fixed_at = NULL, kind_id = NULL, at = ?6").bind(s.id, s.title, hours, at || null, detail, now()).run();
  return { at, hours, outlet: found && found.at === at ? found.outlet : null, changed };
}
