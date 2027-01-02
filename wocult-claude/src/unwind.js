// Unwind's topics, one for each topic page on wocult.com. Anshul, 2 January 2027: broaden Unwind, give films, theatre and the like a
// topic called Entertainment, and spread the ideas across all the topics. Before this the desk recorded no topic, and about two ideas in
// three were festivals, trips and things to do.
import { z } from "zod";

// id is the topic's item in Webflow, for the unwind-topic field. type is the matching option of unwind-type.
// Entertainment uses the page that is still called Paused on the site (podcasts, films and series).
export const UNWIND = {
  "Entertainment": { id: "6b29ca8fad27c798c6189802", type: "7f132f839b50992e3288c87b87ca1534", covers: "films in cinemas and at home, series, theatre, stand-up comedy, dance, television, documentaries, podcasts, games. What to watch, see or listen to, and why it suits an evening after work" },
  "Music": { id: "6b29ca8fad27c798c6189806", type: "6de0030fefd0bc50da14353fa55c9f4e", covers: "songs, albums, playlists, concerts, music festivals, instruments to try" },
  "Books": { id: "6b29ca8fad27c798c6189804", type: "fed093235d2f6c408418e8cff0482a06", covers: "novels, non-fiction, translations, comics, audiobooks, reading habits, literature festivals and book fairs" },
  "The table": { id: "6b29ca8fad27c798c61897f8", type: "5e23a08234fe0f703885dc4d5aa8c6ec", covers: "cooking, seasonal food, restaurants, tea, coffee and drinks, lunch at work" },
  "Experiences": { id: "6b29ca8fad27c798c61897f6", type: "22b2ec614ae6b398cc4991915bb5823f", covers: "trips, long weekends, walks, museums and art, nature, sport to watch or play, fairs and city festivals, hobbies" },
  "Health first": { id: "6b29ca8fad27c798c61897fa", type: "820618a8f53b255112bdf9babca9232b", covers: "sleep, rest, movement, desk aches, calm, the mind. Every claim needs the study or official guidance itself. No diets, no weight loss, no cures" },
  "Performance wear": { id: "6b29ca8fad27c798c61897fc", type: "9ec1e19321b9db2b1374677fbe140050", covers: "what to wear: office clothes, sarees, fabrics, shoes, dressing for the weather, looking after clothes" },
  "Look your best": { id: "6b29ca8fad27c798c61897fe", type: "5e6a35b9f456ba9d48be9847cbd47fce", covers: "skin, hair, grooming, make-up, fragrance, in everyday terms and without promises" },
  "Power accessories": { id: "6b29ca8fad27c798c6189800", type: "091ee92ac48bdaa986afeb4dff4bf82c", covers: "bags, watches, pens, glasses, jewellery, desk things, useful gadgets. Never an advertisement" }
};
export const UNWIND_NAMES = Object.keys(UNWIND);
export const UNWIND_SCHEMA = ["CREATE TABLE IF NOT EXISTS unwind_topics (story_id INTEGER PRIMARY KEY, topic TEXT NOT NULL, at TEXT NOT NULL)"];
export const topicField = z.enum(UNWIND_NAMES).optional().describe(`Needed for every Unwind idea: its topic. ${UNWIND_NAMES.map((n) => `${n}: ${UNWIND[n].covers}`).join(". ")}`);

export const topicOf = async (q, id) => (await q("SELECT topic FROM unwind_topics WHERE story_id = ?", id).first())?.topic || "";
export const saveTopic = (q, id, topic, at) => q("INSERT INTO unwind_topics (story_id, topic, at) VALUES (?, ?, ?) ON CONFLICT(story_id) DO UPDATE SET topic = excluded.topic", id, topic, at).run();

// Every topic, the one with the fewest ideas this week first. A topic is due while it has had less than an equal share.
export async function turns(q) {
  const week = new Date(Date.now() - 7 * 86400000).toISOString(), { results } = await q("SELECT topic, max(at) AS last, sum(at > ?) AS n FROM unwind_topics GROUP BY topic", week).all(), by = new Map(results.map((r) => [r.topic, r]));
  return UNWIND_NAMES.map((name) => ({ name, last: by.get(name)?.last || "", week: by.get(name)?.n || 0 })).sort((a, b) => a.week - b.week || (a.last < b.last ? -1 : a.last > b.last ? 1 : 0)).map((t, n, all) => ({ ...t, due: t.week <= all.reduce((sum, x) => sum + x.week, 0) / all.length }));
}
// What is wrong with the topics of an email's Unwind ideas, or nothing.
export async function spread(q, ideas, why) {
  const bare = ideas.find((p) => !p.topic), enough = why.length > 20;
  if (bare && !enough) return `Give "${bare.title}" a topic: ${UNWIND_NAMES.join(", ")}. If the tool does not take topic yet, say so in no_unwind and name the topic of each Unwind idea there.`;
  const mine = ideas.map((p) => p.topic).filter(Boolean), twice = mine.find((t, n) => mine.indexOf(t) !== n);
  if (twice) return `Two Unwind ideas in this email are about ${twice}. Each one needs a different topic, so keep the better one and find another.`;
  if (mine.length < 2 || enough) return "";
  const due = (await turns(q)).filter((t) => t.due).map((t) => t.name), other = mine.filter((t) => !due.includes(t));
  return other.length > 1 ? `Unwind goes round all its topics. Only one idea in an email may be from a topic that has already had its share this week, and this one has ${other.join(" and ")}. These have had the fewest: ${due.join(", ")}. If nothing good can be found there, say where you looked in no_unwind.` : "";
}
export const HOW_TOPICS = "Unwind has nine topics, and the ideas must go round all of them (method, step 4). Start with those marked due: they have had less than their share this week. Search the web for them first, with questions a reader has after work, and do not wait for a festival or a date: what to watch tonight, a play worth a ticket, a pair of shoes that lasts. Every Unwind idea in an email has a different topic, and at most one may come from a topic that is not due.";
