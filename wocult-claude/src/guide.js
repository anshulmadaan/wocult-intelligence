// The two reference tabs on the Desk screen (Anshul, 28 December 2026): how we find stories, and our standards.
// The words live in the desk's own database, not in this public repository, and only signed-in staff can read them.
// Nobody can edit them on the screen. They are changed from a Claude chat, in the guide table.
import { makeArt } from "./art.js";
import { artUrl } from "./desk.js";

export const GUIDE_SCHEMA = ["CREATE TABLE IF NOT EXISTS guide (name TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)"];
export const GUIDES = ["flow", "standards"];
export async function guide(db, name) {
  await db.batch(GUIDE_SCHEMA.map((s) => db.prepare(s)));
  const r = await db.prepare("SELECT data, updated_at FROM guide WHERE name = ?").bind(name).first();
  return r ? { ...JSON.parse(r.data), updated_at: r.updated_at } : { empty: true };
}
// Draws sample posts with the desk's real templates. Put a list of { name, section, date, post } in meta as guide_draw; the addresses come back in guide_drawn.
export async function drawSamples(env, db) {
  const asked = (await db.prepare("SELECT value FROM meta WHERE key = 'guide_draw'").first())?.value; if (!asked) return;
  await db.prepare("DELETE FROM meta WHERE key = 'guide_draw'").run();
  const out = {}; for (const s of JSON.parse(asked)) out[s.name] = await makeArt(env, s.section, s.date || "", s.post, "instagram").then((a) => artUrl(a.file || a.preview), (e) => `failed: ${e.message}`);
  await db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('guide_drawn', ?)").bind(JSON.stringify(out)).run();
}
