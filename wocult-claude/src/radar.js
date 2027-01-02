// Finds stories about work that several big media houses are running at once, from their own feeds. Plain code, no Claude tokens.
export const WORK = /\blayoffs?\b|laid[- ]off|lay(s|ing)? off|job (cuts?|loss(es)?|offers?|market)|\bhiring\b|\bjobs?\b|jobseekers?|\bsalar(y|ies)\b|pay (hike|cut|rise|commission)|\bappraisals?\b|increments?|\bwages?\b|\bemployees?\b|\bstaff(ers)?\b|\bworkers?\b|workforce|workplace|work from home|\bWFH\b|return to office|office days|hybrid work|notice period|\bresign(s|ed|ation)?\b|\bgratuity\b|provident fund|\bEPFO?\b|\bESIC\b|labou?r (codes?|laws?|ministry)|maternity|paternity|\bPOSH\b|moonlight|\bH-?1B\b|\bwork (visa|permit)s?\b|green card|offshor|\bGCCs?\b|\bTCS\b|\bInfosys\b|\bWipro\b|HCLTech|Tech Mahindra|Cognizant|Accenture|\bIT (firms?|companies|sector|services|giants?)\b|burnout|work(ing)? hours|\d\d-hour (work)?week|four-day week|freshers?\b|campus (placement|recruitment|hiring)|\bplacements?\b|\btechies?\b|unpaid|insolven|bankrupt|shut(s|ting)? (down|shop)|\bstrikes? (work|by)|paid leave|paid holiday/i;
// Words that make a story about crime, sport, war or a celebrity, whatever job the person had.
const OTHER = /\bmurder|behead|severed|\brap(e|ed|ist)\b|sexually|suicide|stabb|\bkill(s|ed|ing)?\b|\bdies\b|\bdead\b|\bbody found|missile|airstrike|hezbollah|hamas|\bcricket|\bIPL\b|\bodi\b|\bT20\b|\bwicket|\bactor\b|\bactress|box office|bollywood|wedding|chief of staff|horoscope|\bbless\b/i;
const STOP = new Set("a an and are as at be been but by can could did do does for from had has have he her here his how if in into is it its may more most new no not now of off on one or our out over own say says said she should so some than that the their them then there these they this to too up us was we were what when where which who why will with would you your after against amid among all also about before during between check know need full list details explained explains live updates update top big key latest news india indian year years day days month months week 2026 2027 2025 crore lakh rs per cent first just get gets make makes take takes use still even much many who's here's what's india's report reports via vs through under while without next back told gives give set sets see sees two three four five".split(" "));
const stem = (w) => w.replace(/'s$/, "").replace(/(ies)$/, "y").replace(/(sses|shes|ches|xes)$/, (m) => m.slice(0, -2)).replace(/([a-z]{3,})(ations?|ions?|ments?|ing|ed|s)$/, "$1");
const split = (title) => [...new Set(title.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").replace(/h-1b/g, "h1b").replace(/([a-z])-([a-z])/g, "$1 $2").match(/[a-z0-9][a-z0-9']+/g) || [])].filter((w) => !STOP.has(w) && !/^\d{1,2}$/.test(w)).map(stem).filter((w) => w.length > 1);

// Taking a headline apart is the slow part, and the free plan stops anything that runs long, so each headline is taken
// apart once and kept (28 December 2026: desk_gaps and desk_local were cut off in every scan that day).
const KEPT = new Map(), MOST_KEPT = 30000;
function parts(title) {
  let p = KEPT.get(title);
  if (!p) { if (KEPT.size >= MOST_KEPT) KEPT.clear(); const list = split(title); p = { list, set: new Set(list) }; KEPT.set(title, p); }
  return p;
}
export const words = (title) => parts(title).list;
// Which headlines hold a word. Only headlines that share two words can be the same story.
export function index(titles) {
  const where = new Map(); titles.forEach((t, n) => { for (const w of words(t)) { const l = where.get(w); if (l) l.push(n); else where.set(w, [n]); } });
  return (title) => { const count = new Map(), out = []; for (const w of words(title)) for (const n of where.get(w) || []) { const c = (count.get(n) || 0) + 1; count.set(n, c); if (c === 2) out.push(n); } return out; };
}

export function weights(titles) {
  const df = new Map(); for (const t of titles) for (const w of words(t)) df.set(w, (df.get(w) || 0) + 1);
  const n = Math.max(titles.length, 200); return (w) => Math.log(1 + n / (1 + (df.get(w) || 0)));
}
export function alike(a, b, idf) {
  const A = parts(a), B = parts(b), shared = A.list.filter((w) => B.set.has(w)); if (shared.length < 2) return 0;
  const sum = (s) => { let x = 0; for (const w of s) x += idf(w); return x; }; return sum(shared) / Math.min(sum(A.list), sum(B.list));
}
// items: { outlet, title, url, at }. Returns groups of the same story, the widest first.
export function group(items, idf, near = 0.4, hours = 30) {
  const list = [...items].sort((a, b) => a.at.localeCompare(b.at)).map((i) => { const w = words(i.title); return { ...i, w, ms: Date.parse(i.at), sum: w.reduce((x, t) => x + idf(t), 0) }; }), where = new Map(), groups = [];
  list.forEach((i, n) => {
    const shared = new Map(); for (const t of i.w) { const weight = idf(t); for (const m of where.get(t) || []) { const s = shared.get(m); if (s) { s[0]++; s[1] += weight; } else shared.set(m, [1, weight]); } }
    const by = new Map(); for (const [m, [count, sum]] of shared) if (count > 1 && i.ms - list[m].ms < hours * 3600000) { const g = list[m].g, v = sum / Math.min(i.sum, list[m].sum), l = by.get(g); if (l) l.push(v); else by.set(g, [v]); }
    let best = null, score = near;
    for (const [g, s] of by) { s.sort((x, y) => y - x); const v = groups[g].length > 2 ? (s[0] + (s[1] || 0)) / 2 : s[0]; if (v >= score) { score = v; best = g; } }
    if (best === null) { best = groups.length; groups.push([]); }
    i.g = best; groups[best].push(i); for (const t of i.w) { const l = where.get(t); if (l) l.push(n); else where.set(t, [n]); }
  });
  return groups.map((g) => ({ items: g.map(({ outlet, title, url, at, found_at, first }) => ({ outlet, title, url, at, found_at, first })), outlets: [...new Set(g.map((x) => x.outlet))] })).sort((a, b) => b.outlets.length - a.outlets.length);
}
export const aboutWork = (g) => { const hits = g.items.filter((i) => WORK.test(i.title)).length, other = g.items.filter((i) => OTHER.test(i.title)).length; return hits > 0 && other * 2 < g.items.length && hits * 3 >= g.items.length; };
export const offTopic = (g) => g.items.filter((i) => OTHER.test(i.title)).length * 2 >= g.items.length;

// The same employer in trouble, or changing its staff, in two newsrooms: the headlines may share nothing but its name.
const COMPANY = /\b(SpiceJet|IndiGo|Air India|Akasa|TCS|Infosys|Wipro|HCLTech|Tech Mahindra|LTIMindtree|LTM|Cognizant|Accenture|Capgemini|IBM|Oracle|Amazon|Google|Microsoft|Meta|Flipkart|Myntra|Meesho|Swiggy|Zomato|Eternal|Blinkit|Zepto|Paytm|PhonePe|Ola|Uber|Rapido|Urban Company|Byju'?s|Unacademy|PhysicsWallah|upGrad|Nykaa|Zoho|Freshworks|Reliance|Jio|Airtel|Vodafone Idea|BSNL|Tata Motors|Tata Steel|Mahindra|Maruti|Hyundai|Adani|Vedanta|L&T|Larsen|HDFC Bank|ICICI Bank|Axis Bank|Kotak|SBI|Yes Bank|IndusInd|Bajaj Finserv|Deloitte|EY|KPMG|PwC|Goldman Sachs|JPMorgan|Citi|Wells Fargo|Hindustan Unilever|HUL|ITC|Nestle|Samsung|Foxconn|Intel|Dell|Cisco|Salesforce|Adobe)\b/i;
const STAFF = /layoff|laid off|lays? off|job cuts?|\bsalar|\bstaff\b|employees|\bworkers|unpaid|\bcrisis\b|shut(s|ting)? down|insolven|bankrupt|\bstrike\b|protest|hiring freeze|pay hike|pay cut|appraisal|work from office|return to office|notice period|offer letters?|offers? (withdrawn|revoked)|recruitment/i;
export function sameCompany(items, hours = 12) {
  const by = new Map();
  for (const i of items) { const c = i.title.match(COMPANY)?.[1].toLowerCase(); if (c && STAFF.test(i.title) && !OTHER.test(i.title)) by.set(c, [...(by.get(c) || []), i]); }
  return [...by].map(([company, all]) => { const last = Math.max(...all.map((x) => Date.parse(x.at))), g = all.filter((x) => last - Date.parse(x.at) < hours * 3600000); return { company, items: g, outlets: [...new Set(g.map((x) => x.outlet))] }; }).filter((g) => g.outlets.length > 1);
}
export const companyIn = (title) => title.match(COMPANY)?.[1].toLowerCase() || null;

import { fromShelf } from "./shelf.js";
export const RADAR_SCHEMA = ["CREATE TABLE IF NOT EXISTS radar (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, title TEXT NOT NULL, urls TEXT, first_at TEXT, second_at TEXT, at TEXT NOT NULL, story_id INTEGER, who TEXT)"];

const HOUR = 3600000, ago = (h) => new Date(Date.now() - h * HOUR).toISOString();
export async function mediaItems(db, hours) {
  const since = ago(hours), results = (await fromShelf(db, ["media"], since)).filter((r) => r.at > since).sort((a, b) => a.at.localeCompare(b.at)).slice(-12000);
  const seen = new Set(); return results.filter((r) => r.at < new Date(Date.now() + HOUR).toISOString() && !seen.has(r.url) && seen.add(r.url)).map((r) => ({ ...r, outlet: r.outlet.split(":")[0].replace(/ Profit$/, "") }));
}
// Stories we have already sent, so nobody hears about one twice.
async function ours(db) { return (await db.prepare("SELECT id, title, source_url, coverage, created_at, status, chosen_at, EXISTS (SELECT 1 FROM meta WHERE key = 'deleted:' || stories.id) AS deleted FROM stories WHERE created_at > ?1 OR id IN (SELECT CAST(substr(key, 9) AS INTEGER) FROM meta WHERE key LIKE 'deleted:%')").bind(ago(24 * 10)).all()).results.map((s) => ({ ...s, urls: new Set([s.source_url, ...JSON.parse(s.coverage || "[]").map((c) => c.url)]), heads: [s.title, ...JSON.parse(s.coverage || "[]").slice(0, 4).map((c) => c.headline || "")] })); }
// Pass means not now, so a story passed more than a day ago can show up again. A deleted one never does.
const notPassed = (mine) => mine.filter((s) => s.status !== "passed" || s.deleted || (s.chosen_at || "") > ago(24));
const haveIt = (g, mine, idf) => mine.find((s) => g.items.some((i) => s.urls.has(i.url) || s.heads.some((h) => alike(i.title, h, idf) >= 0.4)) || (g.company && Date.parse(s.created_at) > Date.now() - 24 * HOUR && companyIn(s.title) === g.company));
const secondAt = (g) => { const seen = new Set(); for (const i of [...g.items].sort((a, b) => a.at.localeCompare(b.at))) { seen.add(i.outlet); if (seen.size === 2) return i.at; } return null; };

// How common each word is, from three days of headlines. Kept for an hour, because the alert runs every five minutes.
async function commonWords(db) {
  const kept = JSON.parse((await db.prepare("SELECT value FROM meta WHERE key = 'media_titles'").first())?.value || "null");
  if (kept?.at > ago(1)) return weights(kept.titles);
  const titles = (await mediaItems(db, 72)).map((i) => i.title.slice(0, 140));
  await db.prepare("INSERT INTO meta (key, value) VALUES ('media_titles', ?1) ON CONFLICT(key) DO UPDATE SET value = ?1").bind(JSON.stringify({ at: new Date().toISOString(), titles: titles.slice(-9000) })).run();
  return weights(titles);
}
// Work stories, and any kind of news the desk has learned to watch (delays.js), that are spreading and we have not sent.
export async function breaking(db, watched = () => null) {
  const day = await mediaItems(db, 30); if (!day.length) return [];
  const idf = await commonWords(db), mine = await ours(db), known = (await db.prepare("SELECT urls FROM radar WHERE at > ?").bind(ago(96)).all()).results.flatMap((r) => JSON.parse(r.urls || "[]"));
  const told = new Set(known), found = [];
  for (const g of [...group(day, idf).map((x) => (x.outlets.length > 1 && aboutWork(x) ? x : { ...x, kind: watched(x) })).filter((x) => !("kind" in x) || x.kind), ...sameCompany(day)]) {
    // What counts is when we first could have seen it. After a pause, stories from the hours we lost still go out (28 December 2026).
    if (!g.items.some((i) => (i.found_at && !i.first && i.found_at > i.at ? i.found_at : i.at) > ago(3))) continue;
    if (g.items.some((i) => told.has(i.url)) || haveIt(g, mine, idf)) continue;
    g.items.forEach((i) => told.add(i.url)); found.push({ ...g, second_at: secondAt(g) });
  }
  return found;
}
// For the topics we follow (topics.js). Give groups to keep those we have not sent, or nothing to get every unsent story of the last hours.
export async function unsent(db, groups, hours = 30) {
  if (groups && !groups.length) return [];
  const mine = await ours(db); let idf;
  if (!groups) { const items = await mediaItems(db, hours); idf = weights(items.map((i) => i.title)); groups = group(items, idf); } else idf = await commonWords(db);
  const told = new Set((await db.prepare("SELECT urls FROM radar WHERE at > ?").bind(ago(96)).all()).results.flatMap((r) => JSON.parse(r.urls || "[]")));
  return groups.filter((g) => !g.items.some((i) => told.has(i.url)) && !haveIt(g, mine, idf));
}
// Everything three or more newsrooms are running that we have not sent, on any subject, for an editor's eye in each scan.
export async function notCovered(db, hours = 30) {
  const items = await mediaItems(db, 72), idf = weights(items.map((i) => i.title)), mine = notPassed(await ours(db)), day = items.filter((i) => i.at > ago(hours));
  return group(day, idf).filter((g) => g.outlets.length > 1 && (aboutWork(g) || (g.outlets.length > 2 && !offTopic(g))) && !haveIt(g, mine, idf)).slice(0, 60).map((g) => ({ outlets: g.outlets, first: g.items[0].at, latest: g.items.at(-1).at, headlines: g.items.slice(0, 5).map((i) => ({ outlet: i.outlet, title: i.title, url: i.url })) }));
}
// How long after the second newsroom each of our stories went out.
export async function speed(db, days = 7) {
  const { results } = await db.prepare("SELECT id, title, coverage, created_at FROM stories WHERE created_at > ? ORDER BY id DESC").bind(ago(days * 24)).all();
  return results.map((s) => { const times = JSON.parse(s.coverage || "[]").filter((c) => c.published.length > 10).sort((a, b) => Date.parse(a.published) - Date.parse(b.published)), second = times[1]?.published; return second ? { id: s.id, title: s.title, hours: Math.round((Date.parse(s.created_at) - Date.parse(second)) / HOUR * 10) / 10 } : null; }).filter(Boolean);
}

// State and city stories that no national newsroom has, and what the leisure press is running.
const POLITICS = /\bBJP\b|\bCongress\b|\bAAP\b|\bTMC\b|\bBRS\b|\bDMK\b|\bAIADMK\b|\bMLAs?\b|\bMPs?\b|\bpolls?\b|elections?|by-?poll|\bCM\b|chief minister|governor|opposition|arrest|\bheld\b|accused|\bFIR\b|\bcops?\b|police|\bjail|assault|\bmolest|drug|smuggl|accident|crash|drown|\bdie[ds]?\b|\bbody\b|injured|gang|robber|theft|loot|\bGold (rate|price)|ransom|scam|lottery|result(s)? (today|live)|match\b|trophy/i;
const LIFE = /metro|\bbus(es)?\b|traffic|commut|flyover|parking|airport|flight|train|rail|\broads?\b|toll|\bcabs?\b|\bauto(s|rickshaw)?\b|festival|\bfest\b|fair\b|\bmela\b|exhibition|concert|theatre|museum|heritage|\btrek|beach|\bpark\b|lake|\bfood\b|restaurant|cafe|street food|book|library|weekend|tourism|tourist|school|college|fees|hospital|health|clinic|dengue|air quality|\bAQI\b|pollution|water|power cut|electricity|\brent|housing|flats?\b|property tax|\bjobs?\b|hiring|salar|staff|employees|workers|\bIT\b|tech park|startup|co-?working|women|creche|night shift|wage|pension|heatwave|cold wave|rain|new year/i;
export async function localFirst(db, hours = 40) {
  const since = ago(hours), results = (await fromShelf(db, ["local"], since)).filter((r) => (r.published || !r.first) && r.at > since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 4000);
  const national = await mediaItems(db, 96), seen = new Set(), mine = notPassed(await ours(db)), fresh = results.filter((r) => !seen.has(r.url) && seen.add(r.url) && !OTHER.test(r.title) && !POLITICS.test(r.title) && (LIFE.test(r.title) || WORK.test(r.title) || /[^\x00-\x7F]{8}/.test(r.title)));
  const each = new Map(), idf = weights([...national, ...fresh].map((i) => i.title)), near = index(national.map((i) => i.title)), sent = index(mine.map((s) => s.title)), links = new Set(mine.flatMap((s) => [...s.urls]));
  return fresh.filter((i) => !links.has(i.url) && !near(i.title).some((n) => national[n].url !== i.url && alike(i.title, national[n].title, idf) >= 0.45) && !sent(i.title).some((n) => alike(i.title, mine[n].title, idf) >= 0.45)).filter((i) => { const n = (each.get(i.outlet) || 0) + 1; each.set(i.outlet, n); return n <= (/\(\w+\)/.test(i.outlet) ? 10 : 7); }).slice(0, 260);
}
// Health tips and celebrity fitness fill the lifestyle feeds, so only the newest few are kept, for Health first and Look your best.
const BODY = /protein|workout|squat|plank|calf raise|kidney|heart|gut health|menopause|painful|fitness|diet\b|skin|weight loss|blood sugar|sleep target|parenting|symptom/i;
// Work culture, life and research from the rest of the world (Anshul, 29 December 2026). Never used for alerts.
export async function world(db, days = 7) {
  const since = ago(days * 24), results = (await fromShelf(db, ["world"], since)).filter((r) => (r.published || !r.first) && r.at > since).sort((a, b) => b.at.localeCompare(a.at));
  const seen = new Set(), each = new Map(), ours = (r) => WORK.test(r.title) || LIFE.test(r.title) || /office|career|colleague|friend|lonel|introvert|personalit|habit|sleep|commut|retire|marriage|parent|young people|gen z|millennial|overtime|leave\b|burnout|\bAI\b|study|psycholog|culture|trend|why /i.test(r.title);
  return results.filter((r) => !seen.has(r.url) && seen.add(r.url) && ours(r) && !OTHER.test(r.title) && !POLITICS.test(r.title)).filter((r) => { const n = (each.get(r.outlet) || 0) + 1; each.set(r.outlet, n); return n <= 10; }).slice(0, 150).map((r) => ({ ...r, outlet: r.outlet.replace(/^World: /, "") }));
}
export async function leisure(db, days = 10) {
  const since = ago(days * 24), results = (await fromShelf(db, ["unwind"], since)).filter((r) => (r.published || !r.first) && r.at > since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 600);
  // Words that mean celebrity news elsewhere are ordinary in film and theatre (Anshul, 2 January 2027).
  let body = 0; const SHOW = /wedding|\bactors?\b|\bactress(es)?\b|box office|bollywood|\bmatch\b|\bkill(s|ed|ing)?\b|\bmurder\b/gi;
  const seen = new Set(), each = new Map(); return results.filter((r) => !seen.has(r.url) && seen.add(r.url) && !OTHER.test(r.title.replace(SHOW, "")) && !POLITICS.test(r.title.replace(SHOW, "")) && (!BODY.test(r.title) || ++body <= 20)).filter((r) => { const n = (each.get(r.outlet) || 0) + 1; each.set(r.outlet, n); return n <= 14; }).slice(0, 200).map((r) => ({ ...r, outlet: r.outlet.replace(/^Unwind: /, "") }));
}
