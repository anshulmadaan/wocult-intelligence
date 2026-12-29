// The two reference tabs on the Desk screen (Anshul, 28 December 2026): how we find stories, and our standards.
// The words live in the desk's own database, not in this public repository, and only signed-in staff can read them.
// Nobody can edit them on the screen. They are changed from a Claude chat, in the guide table.
import { makeArt } from "./art.js";
import { artUrl, storyDate } from "./desk.js";

export const GUIDE_SCHEMA = ["CREATE TABLE IF NOT EXISTS guide (name TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL)"];
export const GUIDES = ["flow", "standards"];
export async function guide(db, name) {
  await db.batch(GUIDE_SCHEMA.map((s) => db.prepare(s)));
  const r = await db.prepare("SELECT data, updated_at FROM guide WHERE name = ?").bind(name).first();
  return r ? { ...JSON.parse(r.data), updated_at: r.updated_at } : { empty: true };
}
// After a change to the templates, draws a set that is still waiting for the editors again: the same words and pictures in the new look.
// Put the story numbers in meta as redraw, for example 248. A set that has moved on is left alone.
export async function redraw(env, db) {
  const asked = (await db.prepare("SELECT value FROM meta WHERE key = 'redraw'").first())?.value; if (!asked) return;
  await db.prepare("DELETE FROM meta WHERE key = 'redraw'").run(); const out = {};
  for (const id of asked.split(",").map(Number).filter(Boolean)) {
    const r = await db.prepare("SELECT s.*, x.version, x.posts FROM social x JOIN stories s ON s.id = x.story_id WHERE x.story_id = ? AND x.status = 'with_editors'").bind(id).first(); if (!r) { out[id] = "not waiting"; continue; }
    try {
      const posts = []; for (const p of JSON.parse(r.posts)) posts.push(p.given ? { ...p, ...(await makeArt(env, r.section, storyDate(r), p.given)) } : p);
      const u = await db.prepare("UPDATE social SET posts = ? WHERE story_id = ? AND version = ? AND status = 'with_editors' AND posts = ?").bind(JSON.stringify(posts), id, r.version, r.posts).run(); out[id] = u.meta.changes ? posts.map((p) => artUrl(p.preview || p.file)) : "changed meanwhile";
    } catch (e) { out[id] = `failed: ${e.message}`; }
  }
  await db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('redrawn', ?)").bind(JSON.stringify(out)).run();
}
// Draws sample posts with the desk's real templates. Put a list of { name, section, date, post } in meta as guide_draw; the addresses come back in guide_drawn.
export async function drawSamples(env, db) {
  const asked = (await db.prepare("SELECT value FROM meta WHERE key = 'guide_draw'").first())?.value; if (!asked) return;
  await db.prepare("DELETE FROM meta WHERE key = 'guide_draw'").run();
  const out = {}; for (const s of JSON.parse(asked)) out[s.name] = await makeArt(env, s.section, s.date || "", s.post, "instagram").then((a) => artUrl(a.file || a.preview), (e) => `failed: ${e.message}`);
  await db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('guide_drawn', ?)").bind(JSON.stringify(out)).run();
}
