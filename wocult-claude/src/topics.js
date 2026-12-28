// Topics we follow (Anshul, 28 December 2026): the big running stories, kept on a list so that the desk never forgets them.
// This is added on top of everything else. It never limits what a scan may look for or suggest.
// 1. "now" holds stories that are running. "soon" holds dated events, whose alerts start a week before the date.
// 2. For these topics the editors hear at the first newsroom, or from the source itself. All other news still waits for a second one.
// 3. An editor decides what is on the list. A sudden big story is followed at once, and an editor can stop it with one tap.
// 4. Google's trending list for India is saved once a day and judged by the next scan.
import { need } from "./lib.js";
import { mediaItems, unsent } from "./radar.js";

export const TOPIC_SCHEMA = ["CREATE TABLE IF NOT EXISTS topics (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, shelf TEXT NOT NULL, question TEXT, about TEXT, event TEXT, skip TEXT, starts_at TEXT, search TEXT, due TEXT, why TEXT, status TEXT NOT NULL, drop_why TEXT, added_by TEXT NOT NULL, added_at TEXT NOT NULL, on_at TEXT, answered_by TEXT, answered_at TEXT, searched_at TEXT)"];
export const MOST_NOW = 8, A_DAY = 12, EACH_A_DAY = 4;
const HOUR = 3600000, now = () => new Date().toISOString(), ago = (h) => new Date(Date.now() - h * HOUR).toISOString();
// Share tips and daily price lists carry the same names and are never the story.
const NOISE = /shares? (price|jump|rall|rocket|surge|slip|fall|gain|in focus|to buy)|stocks? (to|in|market)|\bsensex\b|\bnifty\b|technical chart|target price|multibagger|(gold|silver) (rate|price)|answer key|horoscope|quote of the day|\bquiz\b|photos?:|in pics/i;
// For alerts only (Anshul, 28 December 2026). The scans still see all of these and may suggest one with a good angle.
const MARKET = /dalal street|(stock|share|equity) markets?(?!.*(scam|fraud|cheat|dup))|\bIPO\b|brokerage|investors? (bet|eye|cheer)/i, VIDEO = /\/(videoshow|videos?)\//i;
// The 8th Pay Commission is told only when something happens: a date, a notice, a decision, a reply in Parliament or a union's demand.
const HAPPENED = { "8th Pay Commission": { on: /\b(notif|notice|announc|approv|cabinet|minist|parliament|lok sabha|rajya sabha|memorand|submi|meets?\b|meeting|panel|consult|more time|extend|extension|delay|deadline|timeline|dates?\b|unions\b|union (demand|leader|write|seek)|employees'? union|federation|staff side|jcm\b|demand|terms of reference|gazette|questionnaire|portal|chairperson|centre (says|clears|sets|rejects)|govt (says|clears|sets|rejects)|government (says|clears|sets|rejects))/i, skip: /calculat|scenario|estimat|project(ed|ion)|how much|expected salary|fiscal deficit|analyst|morgan|motilal|axis bank|jefferies/i } };
const alertable = (t, i) => { const h = HAPPENED[t.name]; return t.fits(i.title) && !MARKET.test(i.title) && !VIDEO.test(i.url || "") && (!h || (h.on.test(i.title) && !h.skip.test(i.title))); };
const T = (name, shelf, question, about, event, skip, starts_at, search, due = null) => ({ name, shelf, question, about, event, skip, starts_at, search, due });
const START = [
  T("Bank and cyber attacks", "now", "Is my salary account safe, and who pays if money goes?", ["bank", "upi", "npci", "rbi", "cert-in", "paytm", "phonepe", "aadhaar", "digilocker", "epfo", "cyberattack", "cyber attack", "cybersecurity", "cyber fraud"], ["cyber", "hacker", "hacked", "breach", "ransomware", "data leak", "deepfake", "phishing", "digital arrest", "dark web", "unauthorised transfer"], ["district", "cricket", "election", "inflation", "smallcap", "share market", "gun sales", "singapore", "china", "france", "asia nations", "coinbase"], "Banks tell the stock exchanges. CERT-In and the RBI warn the public.", ["bank cyber attack India customers", "CERT-In advisory", "RBI bank cyber incident"]),
  T("Snow, fog and travel in the north", "now", "Will I get a refund, and what if I cannot get back to work?", ["snow", "avalanche", "fog", "cold wave", "whiteout", "kashmir", "srinagar", "himachal", "manali", "shimla", "uttarakhand", "gulmarg", "sonamarg"], ["flight", "airport", "trains", "train service", "special train", "railway", "highway", "roads", "stranded", "tourist", "refund", "cancel", "advisory", "red alert", "orange alert", "stuck"], ["terror", "militant", "in us", "new york", "japan", "europe", "wedding", "apprentice", "training", "mall road", "exam"], "The weather office, airlines, the railways and the state governments.", ["Kashmir snowfall flights trains refund", "north India fog flights delayed", "IMD cold wave alert"]),
  T("SpiceJet", "now", "What can its staff and ticket holders do now?", ["spicejet"], [], [], "The airline's filings, DGCA, the aviation ministry and court orders.", ["SpiceJet salaries employees", "SpiceJet refund passengers"]),
  T("AI and jobs", "now", "Is my role next, and what should I do about it?", ["ai", "artificial intelligence", "automation", "layoff", "laid off", "lays off", "job cuts"], ["job", "layoff", "laid off", "lays off", "hiring", "workforce", "employee", "staff", "headcount", "fresher", "techies"], ["cricket", "actor", "net worth", "financially free"], "Company filings and memos, staffing firms, and studies of hiring.", ["AI layoffs India", "IT companies hiring freshers AI"]),
  T("New rules from 1 January", "now", "What do I need to do this week?", ["1 january", "january 1", "jan 1", "1 jan", "new year"], ["rule", "sms alert", "sim binding", "recovery agent", "revised return", "itr", "charges", "kick in", "deadline", "will change", "changes from"], ["horoscope", "celebrat", "party", "green card", "icai", "audit"], "The RBI, the Income Tax Department, the telecom department and the banks' own notices.", ["new rules from 1 January 2027 banks", "RBI digital fraud compensation rules"], "2027-01-10"),
  T("8th Pay Commission", "now", "How much will I get, and when?", ["8th pay", "eighth pay", "pay commission", "fitment factor"], [], ["7th pay commission da", "real estate", "opportunity"], "The commission's own notices, the finance ministry and answers in Parliament.", ["8th Pay Commission latest", "8th pay commission fitment factor date"]),
  T("Railway staff protest week", "soon", "Will my train run, and what are the staff asking for?", ["railway", "railwaymen", "rail union", "loco pilot"], ["protest", "strike", "work to rule", "agitation", "demands"], ["recruitment", "stampede"], "The railway unions' own notices.", ["railway employees protest week January 2027"], "2027-01-04"),
  T("IT company results and hiring", "soon", "Are they hiring, and what does it mean for my raise?", ["tcs", "infosys", "wipro", "hcltech", "tech mahindra", "cognizant", "ltimindtree", "it companies", "it firms"], ["q3", "results", "headcount", "hiring", "attrition", "fresher", "wage hike", "salary hike"], ["share"], "The companies' results, filed with the stock exchanges.", ["TCS Infosys Q3 results headcount hiring January 2027"], "2027-01-11"),
  T("Union Budget 2027", "soon", "Will I pay less tax?", ["budget 2027", "union budget"], ["salaried", "income tax", "tax slab", "standard deduction", "nps", "hra", "80c", "middle class", "tax relief", "home loan", "jobs"], ["sector seeks"], "The finance ministry and the Budget documents.", ["Budget 2027 income tax salaried expectations"], "2027-02-01")
];
const put = (db, t, status, by, on) => db.prepare("INSERT OR IGNORE INTO topics (name, shelf, question, about, event, skip, starts_at, search, due, why, status, added_by, added_at, on_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(t.name, t.shelf, t.question || null, JSON.stringify(t.about || []), JSON.stringify(t.event || []), JSON.stringify(t.skip || []), t.starts_at || null, JSON.stringify(t.search || []), t.due || null, t.why || null, status, by, now(), on ? now() : null);
export async function startTopics(db) {
  if (await db.prepare("SELECT 1 FROM meta WHERE key = 'topics_ready'").first()) return;
  await db.batch([...START.map((t) => put(db, { ...t, why: "On the first list, agreed with Anshul on 28 December 2026." }, "on", "ash", true)), db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('topics_ready', ?)").bind(now())]);
}

// A word of three letters or fewer must stand alone, so that "ai" does not match "air". Longer words match from their start.
const rx = (list) => list.length ? new RegExp(`(?<![a-z0-9])(${list.map((w) => { const x = w.trim(); return x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+") + (x.length < 4 ? "(?![a-z0-9])" : ""); }).join("|")})`, "i") : null;
export function readyTopic(r) {
  const t = { ...r, about: JSON.parse(r.about || "[]"), event: JSON.parse(r.event || "[]"), skip: JSON.parse(r.skip || "[]"), search: JSON.parse(r.search || "[]") }, a = rx(t.about), e = rx(t.event), s = rx(t.skip);
  return { ...t, fits: (v) => Boolean(a) && a.test(v) && (!e || e.test(v)) && !(s && s.test(v)) && !NOISE.test(v) };
}
export const allTopics = async (db) => (await db.prepare("SELECT * FROM topics ORDER BY shelf, due, id").all()).results.map(readyTopic);
export const topicById = async (db, id) => { const r = await db.prepare("SELECT * FROM topics WHERE id = ?").bind(id).first(); return r && readyTopic(r); };
// Alerts for a dated event start a week before it.
export const awake = (list) => list.filter((t) => t.status === "on" && (t.shelf === "now" || !t.due || Date.parse(t.due) - Date.now() < 7 * 24 * HOUR));
const seenAt = (i) => (i.found_at && !i.first && i.found_at > i.at ? i.found_at : i.at);
// What is new in a group for a topic: seen in the last three hours, after the topic went on the list, and worth an alert by itself.
export const newFor = (g, t) => g.items.filter((i) => seenAt(i) > (t.on_at || "") && seenAt(i) > ago(3) && alertable(t, i)).sort((a, b) => a.at.localeCompare(b.at));
export const topicOf = (g, list) => list.find((t) => newFor(g, t).length && g.items.filter((i) => t.fits(i.title)).length * 3 >= g.items.length) || null;

// New documents on our original sources about a topic, before any newsroom has them.
export async function fromTheSource(db, list) {
  if (!list.length) return [];
  const { results } = await db.prepare("SELECT s.name AS outlet, i.title, i.url, i.published, i.found_at FROM sources s CROSS JOIN source_items i ON i.source_id = s.id AND i.found_at > ?1 WHERE i.first = 0 AND s.active = 1 AND s.kind = 'original' ORDER BY i.found_at LIMIT 200").bind(ago(3)).all();
  const mine = results.filter((i) => !i.published || i.published > ago(48)).map((i) => ({ ...i, at: i.found_at, topic: list.find((t) => i.found_at > (t.on_at || "") && alertable(t, i)) })).filter((i) => i.topic);
  return (await unsent(db, mine.map((i) => ({ items: [i], outlets: [i.outlet], kind: i.topic, second_at: null, source: true }))));
}

// What a silent trial would have sent, to test words on real headlines. Nobody is told.
export async function tryTopics(db, list, hours = 72) {
  const groups = await unsent(db, null, hours), out = {};
  for (const t of list) out[t.name] = groups.filter((g) => g.items.filter((i) => t.fits(i.title)).length * 3 >= g.items.length).map((g) => `${g.outlets.length} | ${g.items[0].at.slice(5, 16)} | ${g.items.find((i) => t.fits(i.title)).title.slice(0, 120)}`);
  return out;
}

export const HOW_TOPICS = "These are the big running stories, agreed with Anshul (method, step 13). They are extra: do your own thinking about the reader first, as steps 1 to 5 say, and never let this list replace it or use up its searches. For every topic, go through its headlines and look for something new that answers the reader's question. A trending subject is not yet a Wocult story: 'Couple arrested' is police news, 'Your bank was hacked. Who pays?' is ours. For the topics in search_the_web_for, run one or two fresh searches each, on top of the usual limit. For an event under coming_up, suggest a piece that helps readers prepare, one or two weeks before its date. An alert may already have gone out: check desk_list, and send the story again only with our own angle or a real new development.";
export const HOW_LIST = "Keep the list fresh through topics in desk_scan_done. Add a topic only if people in India will be following it for days and it touches our readers' job, pay, money, family, health, city, travel or time off. Suggest dropping one that has gone quiet or whose date has passed. An editor decides each one. For a sudden, very big story, set follow_now and it is followed at once.";
const HOW_TRENDS = "Google's trending searches in India this morning. Judge this list once a day, now. Most of it is sport, films, phones and politics, and is not for us. Pick only what our readers need to act on or are worried about, then either send it as an idea or suggest it as a topic. If nothing fits, say so in the scan summary.";
const NEW = "An editor typed these in. Set each one up now, in this scan: give its id in topics in desk_scan_done, with the reader's question, the words, where its news begins and what to search. The scan cannot finish without it.";
const short = (t) => ({ topic: t.name, readers_question: t.question, news_begins_at: t.starts_at, ...(t.due && { date: t.due }) });
const istDay = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10), istHour = () => new Date(Date.now() + 330 * 60000).getUTCHours();
// What every scan gets.
export async function forScan(db, when) {
  await startTopics(db); const list = await allTopics(db), on = list.filter((t) => t.status === "on"), groups = await unsent(db, null, 48), fresh = list.filter((t) => t.status === "new");
  const rows = on.map((t) => { const g = groups.filter((x) => x.items.filter((i) => t.fits(i.title)).length * 3 >= x.items.length); return { t, row: { ...short(t), stories_we_have_not_sent: g.sort((a, b) => b.items.at(-1).at.localeCompare(a.items.at(-1).at)).slice(0, 10).map((x) => ({ newsrooms: x.outlets.length, latest: when(x.items.at(-1).at), headline: x.items.at(-1).title, url: x.items.at(-1).url })), found_in_two_days: g.length } }; });
  const next = [...on].filter((t) => t.search.length).sort((a, b) => (a.searched_at || "").localeCompare(b.searched_at || "")).slice(0, 3);
  if (next.length) await db.prepare(`UPDATE topics SET searched_at = ? WHERE id IN (${next.map(() => "?").join(",")})`).bind(now(), ...next.map((t) => t.id)).run();
  const day = istDay(), judged = (await db.prepare("SELECT value FROM meta WHERE key = 'trends_judged'").first())?.value, trends = judged === day || istHour() < 7 ? [] : await trendList(db);
  if (trends.length) await db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('trends_shown', ?)").bind(day).run();
  return { how: HOW_TOPICS, ...(fresh.length && { editors_added_these_so_set_them_up: { how: NEW, topics: fresh.map((t) => ({ id: t.id, topic: t.name, their_note: t.why })) } }), happening_now: rows.filter((r) => r.t.shelf === "now").map((r) => r.row), coming_up: rows.filter((r) => r.t.shelf === "soon").map((r) => r.row), search_the_web_for: next.map((t) => ({ topic: t.name, words_to_start_from: t.search })), keeping_the_list: HOW_LIST, already_suggested_or_stopped: list.filter((t) => ["asked", "off"].includes(t.status)).map((t) => `${t.name}: ${t.status === "off" ? "stopped by an editor" : "waiting for an editor"}`), ...(trends.length && { google_trends_today: { how: HOW_TRENDS, searches: trends } }) };
}

// Google's public list of trending searches in India. Google turns our server away (it answered 429 on 28 December 2026), so a small
// daily task, "Wocult Google Trends check", reads the list with Claude's web reader and saves it here. The next scan judges it.
const kept = async (db) => JSON.parse((await db.prepare("SELECT value FROM meta WHERE key = 'trends'").first())?.value || '{"items":[]}');
export const saveTrends = (db, items) => db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('trends', ?)").bind(JSON.stringify({ at: now(), items: items.map((i) => ({ ...i, seen: now() })) })).run();
const trendList = async (db) => (await kept(db)).items.filter((i) => i.seen > ago(12)).map((i) => `${i.search} (${i.size} searches): ${(i.news || []).join(" / ")}`);
export const trendsJudged = (db) => db.prepare("INSERT OR REPLACE INTO meta (key, value) SELECT 'trends_judged', value FROM meta WHERE key = 'trends_shown'").run();

// What a scan wants to change. Adding and dropping are only suggestions, unless a big story cannot wait.
export async function changeTopics(db, changes) {
  const list = await allTopics(db), ask = [], begun = [];
  for (const c of changes) {
    if (c.action === "drop") { const t = list.find((x) => x.name.toLowerCase() === c.name.toLowerCase() && x.status === "on"); need(t, `There is no topic called "${c.name}" on the list.`); if (!t.drop_why) { await db.prepare("UPDATE topics SET drop_why = ? WHERE id = ?").bind(c.why, t.id).run(); ask.push({ ...t, drop_why: c.why }); } continue; }
    need(c.question && c.about?.length && c.starts_at && c.search?.length, `Give question, about, starts_at and search for "${c.name}".`); need(!/\u2014/.test(JSON.stringify(c)), "No em dashes, please."); need(c.shelf !== "soon" || c.due, "An event under soon needs its date in due.");
    const t = readyTopic({ ...c, about: JSON.stringify(c.about), event: JSON.stringify(c.event || []), skip: JSON.stringify(c.skip || []), search: JSON.stringify(c.search) }), hits = (await tryTopics(db, [t]))[t.name];
    need(hits.length <= 45, `Too wide: these words match ${hits.length} stories in three days, such as ${hits.slice(-4).join("; ")}. Use more exact words.`);
    const asked = c.id && list.find((x) => x.id === c.id && x.status === "new");
    if (asked) { await db.prepare("UPDATE topics SET question = ?, about = ?, event = ?, skip = ?, starts_at = ?, search = ?, shelf = ?, due = ?, status = 'on', on_at = ? WHERE id = ?").bind(c.question, JSON.stringify(c.about), JSON.stringify(c.event || []), JSON.stringify(c.skip || []), c.starts_at, JSON.stringify(c.search), c.shelf, c.due || null, now(), asked.id).run(); begun.push(await topicById(db, asked.id)); continue; }
    if (list.some((x) => x.name.toLowerCase() === c.name.toLowerCase())) continue;
    need(c.follow_now || c.shelf === "soon" || list.filter((x) => x.status === "on" && x.shelf === "now" && !x.drop_why).length < MOST_NOW || changes.some((x) => x.action === "drop"), `The list already has ${MOST_NOW} running topics. Suggest dropping one as well.`);
    const r = await put(db, c, c.follow_now ? "on" : "asked", "claude", c.follow_now).run(); if (r.meta.changes) { const row = await topicById(db, r.meta.last_row_id); (c.follow_now ? begun : ask).push(row); }
  }
  const left = (await allTopics(db)).filter((t) => t.status === "new");
  need(!left.length, `The scan is not finished. ${NEW} Waiting: ${left.map((t) => `id ${t.id}, "${t.name}"`).join("; ")}.`);
  return { ask, begun };
}
export async function addTopic(db, name, note, who) {
  const old = (await allTopics(db)).find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (old) { if (old.status !== "on") await answerTopic(db, old.id, "yes", who); return old.about.length ? "on" : "new"; }
  await put(db, { name, shelf: "now", why: note }, "new", who, false).run(); return "new";
}
// Yes means follow it, or keep it. No means do not, or stop.
export async function answerTopic(db, id, answer, who) {
  const t = await topicById(db, id); if (!t) return null;
  const status = answer === "no" ? "off" : t.about.length ? "on" : "new";
  await db.prepare("UPDATE topics SET status = ?1, drop_why = NULL, answered_by = ?2, answered_at = ?3, on_at = CASE WHEN ?1 = 'on' AND status != 'on' THEN ?3 ELSE on_at END WHERE id = ?4").bind(status, who, now(), id).run();
  return { ...t, status, before: t.status };
}
