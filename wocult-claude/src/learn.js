// How the desk learns from the editors (Anshul, 28 December 2026).
// 1. Every piece of writing starts with the rules they agreed and what they asked for on earlier stories.
// 2. When they ask for the same thing on two different stories, Claude suggests one rule by email.
// 3. Only an editor's tap makes it a rule. It then comes with every story that desk_queue hands out.
import { need } from "./lib.js";

export const LEARN_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS rules (id INTEGER PRIMARY KEY AUTOINCREMENT, section TEXT NOT NULL, text TEXT NOT NULL, proof TEXT NOT NULL, status TEXT NOT NULL, asked_at TEXT NOT NULL, answered_at TEXT, answered_by TEXT)",
  "CREATE INDEX IF NOT EXISTS events_type ON events (type, id)"
];
export const EVERY = "Every section";
const TYPES = ["note", "comment", "social_note", "insta_note", "reel_note"], ASKED_A_DAY = 2;
// A company's statement also arrives as a change. Those are its words, not an editor's taste, so the desk never learns from them.
const theirs = (text) => /has replied to our request for a statement|^Write it from this angle: |^Add one line to the story: Wocult asked /.test(text);
const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function feedback(db) {
  const { results } = await db.prepare(`SELECT e.id, e.story_id, e.at, e.who, e.type, e.text, s.section, s.title FROM events e JOIN stories s ON s.id = e.story_id WHERE e.id IN (${TYPES.map(() => "SELECT id FROM (SELECT id FROM events WHERE type = ? ORDER BY id DESC LIMIT 80)").join(" UNION ")}) ORDER BY e.id DESC`).bind(...TYPES).all();
  return results.filter((e) => ["ash", "divya"].includes(e.who) && e.text?.trim().length > 8 && !theirs(e.text));
}

const HOW = "The editors want the desk to learn from what they ask for. Before you write, read agreed_rules and follow every one. Then read past_feedback, their own words on earlier stories, and check your work against it before you send it, so they need not ask twice. Something that was only about one story, such as a fact to add, stays with that story. The rulebook and the editors' newest words win where they differ. Only when all the work is sent and desk_queue says nothing is waiting, see whether editors have asked for the same thing on two or more different stories, counting this one. If so, and no agreed, waiting or refused rule covers it, call desk_suggest_rule once (load it with ToolSearch if it is not loaded). Never say in a story or a post that a rule comes from an editor.";
export async function lessons(db, story, names, when) {
  const all = await feedback(db), { results: rules } = await db.prepare("SELECT * FROM rules ORDER BY id").all(), fits = (r) => r.section === EVERY || r.section === story.section;
  const show = (e) => ({ feedback_id: e.id, story: `#${e.story_id} ${e.title}`, section: e.section, about: { social_note: "LinkedIn post", insta_note: "Instagram post", reel_note: "reel" }[e.type] || "story", at: when(e.at), who: names(e.who), text: e.text.slice(0, 700) });
  const others = all.filter((e) => e.story_id !== story.id), near = others.filter((e) => e.section === story.section).slice(0, 12), far = others.filter((e) => e.section !== story.section).slice(0, 20 - near.length);
  const text = (r) => (r.section === EVERY ? r.text : `${r.section}: ${r.text}`);
  return { how: HOW, agreed_rules: rules.filter((r) => r.status === "yes" && fits(r)).map((r) => r.text), past_feedback: [...near, ...far].map(show), feedback_on_this_story: all.filter((e) => e.story_id === story.id).map((e) => ({ feedback_id: e.id, text: e.text.slice(0, 200) })), waiting_or_refused_rules: rules.filter((r) => r.status !== "yes").map((r) => `${r.status === "no" ? "Refused" : "Waiting for an answer"}: ${text(r)}`) };
}

export async function suggestRule(db, { rule, section, feedback_ids }) {
  const ids = [...new Set(feedback_ids)], all = await feedback(db), proof = ids.map((id) => all.find((e) => e.id === id));
  need(proof.every(Boolean), "Each feedback_id must be one that desk_queue returned under learned.");
  need(new Set(proof.map((e) => e.story_id)).size >= 2, "A rule needs the same request on at least two different stories. Until then it stays with its story.");
  need(!/\u2014/.test(rule), "The rule has an em dash. Rewrite it.");
  const { results: rules } = await db.prepare("SELECT * FROM rules").all(), same = rules.find((r) => plain(r.text) === plain(rule));
  need(!same, `This rule is already ${{ yes: "agreed", no: "refused", asked: "waiting for an answer" }[same?.status]}.`);
  need(rules.filter((r) => r.asked_at > new Date(Date.now() - 86400000).toISOString()).length < ASKED_A_DAY, `The editors have been asked about ${ASKED_A_DAY} rules in the last day. Keep this one for another day.`);
  const row = await db.prepare("INSERT INTO rules (section, text, proof, status, asked_at) VALUES (?, ?, ?, 'asked', ?) RETURNING *").bind(section, rule.trim(), JSON.stringify(ids), new Date().toISOString()).first();
  return { row, proof };
}
export const ruleOf = (db, id) => db.prepare("SELECT * FROM rules WHERE id = ?").bind(id).first();
export const allRules = async (db) => (await db.prepare("SELECT * FROM rules ORDER BY id DESC").all()).results;
export const answerRule = (db, id, status, who) => db.prepare("UPDATE rules SET status = ?, answered_at = ?, answered_by = ? WHERE id = ? AND status != ? RETURNING *").bind(status, new Date().toISOString(), who, id, status).first();

// How many changes a story needed after its first draft, for stories that went live in a week. Fewer means the desk is learning.
export async function changesAStory(db, from, to) {
  const { results } = await db.prepare("SELECT s.id, s.title, (SELECT count(*) FROM events e WHERE e.story_id = s.id AND e.type = 'comment' AND e.who IN ('ash', 'divya')) AS n FROM stories s WHERE s.status = 'published' AND s.published_at > ? AND s.published_at <= ? ORDER BY n DESC").bind(from, to).all();
  const changes = results.reduce((a, s) => a + s.n, 0);
  return { stories: results.length, changes, each: results.length ? Math.round((changes / results.length) * 10) / 10 : null, untouched: results.filter((s) => !s.n).length, most: results.filter((s) => s.n > 1).slice(0, 3) };
}
