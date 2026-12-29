// Which news should reach us early? Only the editors decide (Anshul, 29 December 2026: "You don't decide. Not every story needs to be captured earlier.").
// A late story is only a question to them. Nothing is changed, and no scan spends time on it, until one of them says yes.
export const EARLY_SCHEMA = ["CREATE TABLE IF NOT EXISTS early (key TEXT PRIMARY KEY, answer TEXT NOT NULL, who TEXT NOT NULL, at TEXT NOT NULL, note TEXT)"];
const now = () => new Date().toISOString();
const save = (db, key, answer, who, note = "") => db.prepare("INSERT INTO early (key, answer, who, at, note) VALUES (?1,?2,?3,?4,?5) ON CONFLICT(key) DO UPDATE SET answer = ?2, who = ?3, at = ?4, note = CASE WHEN ?5 = '' THEN note ELSE ?5 END").bind(key, answer, who, now(), note).run();
export const approveKind = (db, id, who) => save(db, `kind:${id}`, "yes", who);
// Kinds agreed in a chat have no story behind them. Kinds the desk added after a late story need an editor's yes.
export const approved = async (db, k) => !k.story_id || (await db.prepare("SELECT answer FROM early WHERE key = ?").bind(`kind:${k.id}`).first())?.answer === "yes";

export async function answerEarly(db, type, id, answer, who, note = "") {
  if (type === "kind") {
    const k = await db.prepare("UPDATE kinds SET active = ? WHERE id = ? RETURNING *").bind(answer === "yes" ? 1 : 0, id).first(); if (!k) return null;
    await save(db, `kind:${id}`, answer, who, note); return { title: k.label };
  }
  const d = await db.prepare("SELECT * FROM delays WHERE story_id = ?").bind(id).first(); if (!d) return null;
  await save(db, `story:${id}`, answer, who, note);
  // Yes puts it on the next scan's list. No closes it. A delay that is already fixed stays as it is.
  if (["asked", "declined", "open"].includes(d.status)) await db.prepare("UPDATE delays SET status = ? WHERE story_id = ?").bind(answer === "yes" ? "open" : "declined", id).run();
  return { title: d.title };
}
export async function earlyList(db) {
  const says = new Map((await db.prepare("SELECT * FROM early").all()).results.map((r) => [r.key, r])), list = (await db.prepare("SELECT k.*, s.title AS story FROM kinds k LEFT JOIN stories s ON s.id = k.story_id ORDER BY k.id").all()).results.map((k) => ({ ...k, said: says.get(`kind:${k.id}`) || null }));
  return {
    undecided: list.filter((k) => k.active && k.story_id && !k.said), on: list.filter((k) => k.active && (!k.story_id || k.said)), off: list.filter((k) => !k.active),
    stories: (await db.prepare("SELECT story_id, title, hours, status FROM delays WHERE status IN ('asked','open') ORDER BY at DESC LIMIT 30").all()).results
  };
}
