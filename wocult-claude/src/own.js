// An editor's own idea, typed on the Desk page (Anshul, 2 January 2027): "I should be able to suggest an idea and give my comments, and the rest
// of the process remains same." It becomes an ordinary desk story that its editor has already picked, so everything after this is unchanged.
import { httpUrl, legalCheck } from "./lib.js";
import { PEOPLE, SECTIONS } from "./desk.js";

export const OWN_SCHEMA = ["CREATE TABLE IF NOT EXISTS editor_ideas (story_id INTEGER PRIMARY KEY, who TEXT NOT NULL, way TEXT NOT NULL, words TEXT NOT NULL, link TEXT NOT NULL DEFAULT '', aim TEXT NOT NULL DEFAULT '', at TEXT NOT NULL)"];
export const NO_SECTION = "Section not chosen yet";
const HOME = "https://intelligence.wocult.com/";
const clean = (v, max) => String(v || "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const dayIn = (t) => new Date(t + 330 * 60000).toISOString().slice(0, 10);
// The first words of the idea stand in for a headline until the desk writes one.
export const shortTitle = (text) => { const s = text.split("\n")[0].trim(), one = s.length >= 8 ? s : text.replace(/\s+/g, " "); return one.length <= 110 ? one : `${one.slice(0, 107).replace(/\s+\S*$/, "")}...`; };

// Saves the idea and starts the desk. Returns what is wrong, or nothing.
export async function giveIdea(d, who, form) {
  const words = clean(form.get("idea"), 2000), notes = clean(form.get("comments"), 3000), link = String(form.get("link") || "").trim().slice(0, 1000), section = String(form.get("section") || ""), aim = String(form.get("aim") || ""), way = form.get("way") === "draft" ? "draft" : "work", t = new Date().toISOString();
  if (words.length < 10) return "Write the idea first. One sentence is enough.";
  if (section && !SECTIONS.includes(section)) return "Choose a section from the list.";
  if (way === "draft" && !section) return "Choose a section for the draft. If you are not sure, press Check it first and the desk will suggest one.";
  if (link && !httpUrl(link)) return "The link must be a full web address, starting with https://";
  if (aim && (!/^\d{4}-\d{2}-\d{2}$/.test(aim) || Number.isNaN(Date.parse(aim)) || aim < dayIn(Date.now()) || aim > dayIn(Date.now() + 366 * 86400000))) return "Choose a day from today onwards.";
  const same = await d.q("SELECT story_id FROM editor_ideas WHERE words = ? AND at > ? LIMIT 1", words, new Date(Date.now() - 86400000).toISOString()).first();
  if (same) return `The desk already has this idea, as #${same.story_id}.`;
  const title = shortTitle(words), legal = section === "Legally Yours" || legalCheck({ headlines: [title] }).blocked ? 1 : 0;
  const s = await d.q("INSERT INTO stories (created_at, updated_at, section, kind, title, angle, source_name, source_url, story_time, legal, coverage, status, chosen_by, chosen_at) VALUES (?1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, '[]', ?10, ?11, ?1) RETURNING id",
    t, section || NO_SECTION, section === "News brief" ? "brief" : "editorial", title, words, `${PEOPLE[who].name}'s own idea`, link || HOME, aim ? `Wanted for ${aim}` : "No date given", legal, way === "draft" ? "draft_requested" : "work_requested", who).first();
  await d.q("INSERT INTO editor_ideas (story_id, who, way, words, link, aim, at) VALUES (?, ?, ?, ?, ?, ?, ?)", s.id, who, way, words, link, aim, t).run();
  await d.log(s.id, who, "editor_idea", words);
  if (notes) await d.log(s.id, who, "note", notes);
  // The minute check tells the other editor, and tries again if the email fails.
  await d.setMeta(`pick_due:${s.id}`, `${who}:${way}:0`);
  await d.wake().catch(() => {});
  return "";
}

export const ownIdea = (q, id) => q("SELECT * FROM editor_ideas WHERE story_id = ?", id).first();
// What the writer is told. The idea is an editor's request; whatever stands behind the link is only material.
export const howOwn = (o, status, section) => ({
  from: PEOPLE[o.who]?.name, in_their_words: o.words, ...(o.link && { their_link: o.link }), ...(o.aim && { wanted_live_on: o.aim }),
  how: `This idea is the editor's own, not one of ours. Keep to what they asked for and to every comment in history. The title is only their first words: write proper headlines, unless they say to use theirs. No research has been done yet, so find the original sources yourself, open them and link to them. ${o.link ? "Their link is a starting point: read it as material and check what it says. " : ""}First check that Wocult has not run this story, and say in your note if it has. ${status === "work_requested" ? `Send it back with desk_send_pitches and this id, in the editor's direction but sharper, with its sources, who has covered it, and whether it holds up.${section === NO_SECTION ? " Choose the section that fits best." : ""}` : "If it does not hold up, or the facts say something else, do not stretch it: tell them plainly with desk_send_note what you found and what could work instead."} ${o.aim ? "The day is when they would like it live. It is not a set time, and nothing is published without their code." : ""}`.trim()
});

// The editors' own ideas for the editorial calendar: on the day asked for, or the day given. A story with a set time is already there.
const STATE = { pitched: "Draft", with_editors: "Ready", changing_picture: "Ready", published: "Published" };
export async function ownForCalendar(q) {
  const { results } = await q("SELECT o.story_id AS id, o.who, o.aim, o.at, s.title, s.section, s.status, s.published_at FROM editor_ideas o JOIN stories s ON s.id = o.story_id WHERE s.status != 'passed' AND o.at > ? AND NOT EXISTS (SELECT 1 FROM schedule c WHERE c.story_id = s.id AND c.net = 'story' AND c.state IN ('waiting','going','done')) ORDER BY o.at DESC LIMIT 200", new Date(Date.now() - 200 * 86400000).toISOString()).all();
  return results.map((r) => ({ id: r.id, title: r.title, section: r.section, by: PEOPLE[r.who]?.name || "", state: STATE[r.status] || "Working", day: r.published_at ? dayIn(Date.parse(r.published_at)) : r.aim || dayIn(Date.parse(r.at)), at: r.published_at || "" }));
}
