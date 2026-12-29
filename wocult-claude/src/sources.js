// Original sources: the ministries, regulators, courts, researchers and companies that news comes from.
// Plain code reads each page about every half hour and notes anything new. Claude is not involved.
import { httpUrl } from "./lib.js";
import { SHELF_SCHEMA, KEEP_DAYS, fromShelf, putOnShelf, fillShelf, tidyShelf } from "./shelf.js";

export const SOURCE_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS sources (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, url TEXT NOT NULL UNIQUE, what TEXT, why TEXT, active INTEGER DEFAULT 1, added_at TEXT NOT NULL, checked_at TEXT, ok_at TEXT, fails INTEGER DEFAULT 0, problem TEXT, kind TEXT DEFAULT 'original', via TEXT)",
  "CREATE TABLE IF NOT EXISTS source_items (source_id INTEGER NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, published TEXT, found_at TEXT NOT NULL, first INTEGER DEFAULT 0, PRIMARY KEY (source_id, key))",
  "CREATE INDEX IF NOT EXISTS source_items_found ON source_items (found_at)",
  // Every search by time starts from the sources it needs, so it never reads old headlines (27 December 2026: re-reading them used up the free daily limit).
  "CREATE INDEX IF NOT EXISTS source_items_recent ON source_items (source_id, found_at)",
  "CREATE INDEX IF NOT EXISTS source_items_url ON source_items (url)",
  "CREATE TABLE IF NOT EXISTS source_docs (url TEXT PRIMARY KEY, text TEXT, read_at TEXT NOT NULL, problem TEXT)",
  ...SHELF_SCHEMA
];
const EVERY = 30, MEDIA_EVERY = 10, NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: "..." };
const entities = (v) => v.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { try { return e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NAMED[e.toLowerCase()] ?? m; } catch { return " "; } });
const plain = (v) => entities(String(v || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 300);
const tidyUrl = (href, base) => { try { const u = new URL(plain(href), base); u.hash = ""; for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k); return u.href.slice(0, 900); } catch { return ""; } };

// Routine notices and page furniture that are never a story.
const ROUTINE = /^(appeal no|money market operations|result of .*auction|government stock|auction of|reserve money|adjudication order|ex-parte|exemption order|final order in|judgment dated)|privacy|cookie|terms (and|&) conditions|sell or share my|opens? in (a )?new|disclaimer|subscribe to/i;
const isFeed = (text) => /<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 3000));

// Reads a news feed, or the headlines linked from an ordinary page.
// Mid-day writes Indian time but labels it GMT, so its times are moved back.
export function readItems(text, base) {
  const out = new Map(), add = (key, item) => { if (item.title && !ROUTINE.test(item.title) && httpUrl(item.url) && !out.has(key)) out.set(key, { key, ...item }); };
  if (isFeed(text)) {
    for (const m of text.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)) {
      const x = m[0], shift = /(^|\.)mid-day\.com$/.test(new URL(base).hostname) ? 330 * 60000 : 0, tag = (t) => x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i"))?.[1], at = Date.parse(plain(tag("pubDate") || tag("published") || tag("dc:date") || tag("updated")));
      // Stock exchange feeds give only the company as the title. The subject is in the description.
      const head = plain(tag("title")), more = plain(tag("description")), title = /(^|\.)(nseindia|bseindia)\.com$|(^|\.)sec\.gov$/.test(new URL(base).hostname) && more ? `${head}: ${more}`.slice(0, 300) : head;
      const url = tidyUrl(plain(tag("link")) || x.match(/<link[^>]*href="([^"]+)"/i)?.[1] || "", base);
      add(url, { title, url, published: Number.isNaN(at) ? null : new Date(at - shift).toISOString() });
      if (out.size >= 100) break;
    }
    return [...out.values()];
  }
  const page = text.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ");
  for (const m of page.matchAll(/<a\s([^>]*)>([\s\S]{0,1500}?)<\/a>/gi)) {
    const href = m[1].match(/href\s*=\s*["']([^"']+)["']/i)?.[1], title = plain(m[2]) || plain(m[1].match(/(?:title|aria-label)\s*=\s*"([^"]+)"/i)?.[1]);
    // Short links are menus. A headline or report name is longer.
    if (!href || /^(#|javascript:|mailto:|tel:)/i.test(href) || title.length < 25) continue;
    const url = tidyUrl(href, base); if (url) add(title.toLowerCase(), { title, url, published: null });
    if (out.size >= 200) break;
  }
  return [...out.values()];
}

export const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; WocultDesk/1.0; +https://www.wocult.com)", Accept: "text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "en-IN,en;q=0.9" };
const open = (url) => fetch(url, { signal: AbortSignal.timeout(20000), headers: HEADERS });

export async function fetchItems(url) {
  const r = await open(url);
  if (!r.ok) throw new Error(`The site answered ${r.status}`);
  const text = (await r.text()).slice(0, 1500000), items = readItems(text, r.url || url);
  // Some feeds hold only the last hour or two, so an empty feed is normal. An empty page is not.
  if (!items.length && !isFeed(text)) throw new Error("No headlines could be read on this page");
  // An exchange lists every company. Only large employers matter to our readers.
  return /(^|\.)(nseindia|bseindia)\.com$/.test(new URL(url).hostname) ? items.filter((i) => EMPLOYERS.test(i.title)) : items;
}

export async function checkSource(db, s) {
  const t = new Date().toISOString();
  // Marked first, so two checks never read the same page.
  const take = await db.prepare("UPDATE sources SET checked_at = ? WHERE id = ? AND checked_at IS ?").bind(t, s.id, s.checked_at).run();
  if (!take.meta.changes) return null;
  try {
    const items = await fetchItems(s.url), first = s.ok_at ? 0 : 1;
    // Everything on the page at the first visit is old news, so it is kept but not reported.
    const saved = items.length ? await db.batch(items.map((i) => db.prepare("INSERT OR IGNORE INTO source_items (source_id, key, title, url, published, found_at, first) VALUES (?,?,?,?,?,?,?)").bind(s.id, i.key.slice(0, 900), i.title, i.url, i.published, t, first))) : [];
    items.fresh = items.filter((_, n) => saved[n].meta.changes).map((i) => ({ outlet: s.name, title: i.title, url: i.url, published: i.published, found_at: t, first }));
    await db.prepare("UPDATE sources SET ok_at = ?, fails = 0, problem = NULL WHERE id = ?").bind(t, s.id).run();
    return items;
  } catch (e) { await db.prepare("UPDATE sources SET fails = fails + 1, problem = ? WHERE id = ?").bind(String(e.message || e).slice(0, 200), s.id).run(); return null; }
}

const EMPLOYERS = /tata consultancy|\btcs\b|infosys|wipro|hcl tech|tech mahindra|ltimindtree|\bltm\b|reliance|hdfc bank|icici bank|axis bank|kotak mahindra bank|state bank of india|larsen|adani|tata motors|tata steel|mahindra (&|and) mahindra|maruti|bharti airtel|vodafone idea|hindustan unilever|\bitc\b|eternal|swiggy|paytm|one 97|nykaa|persistent systems|coforge|mphasis|bajaj fin/i;

// What the big media houses have run, from the news feeds they publish for other systems to read. Feeds give the exact time.
export async function searchMedia(db, words, hours) {
  const terms = words.map((w) => w.trim()).filter(Boolean).slice(0, 5);
  const found = await fromShelf(db, ["media", "local", "unwind", "world"], new Date(Date.now() - hours * 3600000).toISOString(), { words: terms });
  const results = found.sort((a, b) => a.at.localeCompare(b.at)).slice(-200);
  const seen = new Set(); return results.filter((r) => !seen.has(r.url) && seen.add(r.url)).map((r) => ({ ...r, outlet: r.outlet.split(":")[0] }));
}
// Sources that refuse our reader are followed through the media feeds instead, by the words their news always carries.
const WATCH = [
  [/^aon\b/i, /\bAon\b/], [/^BSE\b/i, /\b(BSE|stock exchange) filing|exchange filing|regulatory filing/i], [/^CBRE/i, /\bCBRE\b/], [/^Colliers/i, /\bColliers\b/i], [/telecommunications/i, /\bDoT\b|telecom department|department of telecom/i],
  [/^EPFO/i, /\bEPFO?\b|\bPF (withdrawal|interest|rate|account|claim|balance|wage)|provident fund|\bEPS-?95\b|\bUAN\b/i], [/^Infosys/i, /\bInfosys\b/i], [/labour ministry|information bureau/i, /labou?r (ministry|minister|codes?|laws?)|\bMandaviya\b|\bESIC\b|gratuity|minimum wage|gig workers?/i],
  [/^MeitY/i, /\bMeitY\b|\bIT ministry\b|electronics (and|&) IT ministry|data protection (rules|act|board)|\bDPDP\b/i], [/MoSPI/i, /\bMoSPI\b|\bPLFS\b|unemployment rate|labou?r force|\bNSO\b/i], [/^Naukri/i, /\bNaukri\b|JobSpeak|Info Edge/i], [/^PwC/i, /\bPwC\b/], [/^TCS/i, /\bTCS\b|Tata Consultancy/i],
  [/^UIDAI/i, /\bUIDAI\b|\bAadhaar\b/i], [/State Department/i, /\bvisas?\b.*\b(interview|appointment|slots?|consulate|embassy|state department|H-?1B|H-?4|F-?1|B-?1)|\bH-?1B\b/i], [/World Economic Forum/i, /World Economic Forum|\bWEF\b|\bDavos\b/i], [/^foundit/i, /\bfoundit\b/i]
];
const WORK = /\blayoffs?\b|laid off|job cuts?|\bhiring\b|\bhires?\b|\bjobs?\b|jobseekers?|\bsalar(y|ies)\b|pay (hike|cut|rise)|\bappraisals?\b|increments?|\bwages?\b|employees?|\bstaff\b|workforce|workplace|work from home|\bWFH\b|return to office|office days|hybrid work|notice period|resign|\bquit(s|ting)?\b|\bgratuity\b|provident fund|\bEPFO?\b|labou?r code|maternity|paternity|\bPOSH\b|harassment|moonlight|\bH-?1B\b|offshor|\bGCCs?\b|\bTCS\b|\bInfosys\b|\bWipro\b|HCLTech|Cognizant|Accenture|\bIT (firms?|companies|sector|services)\b|burnout|working hours|70-hour|four-day|freshers?|campus placement|\btechies?\b|professionals?\b|\bcareers?\b|\bHR\b|\bboss\b/i;
async function recentMedia(db, hours, limit = 6000) {
  const from = new Date(Date.now() - hours * 3600000).toISOString(), results = (await fromShelf(db, ["media"], from, { enough: limit })).filter((r) => r.at > from).sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
  const seen = new Set(); return results.filter((r) => !seen.has(r.url) && seen.add(r.url)).map((r) => ({ ...r, outlet: r.outlet.split(":")[0] }));
}
export async function blockedInNews(db, blocked, hours) {
  if (!blocked.length) return [];
  const all = await recentMedia(db, hours);
  return blocked.map((s) => { const w = WATCH.find(([n]) => n.test(s.name))?.[1]; return { source: s.name, headlines: w ? all.filter((r) => w.test(r.title)).slice(0, 12) : [] }; });
}
export const workHeadlines = async (db, hours) => (await recentMedia(db, hours)).filter((r) => WORK.test(r.title)).slice(0, 200);

// The time a feed gave for one story.
export async function feedItem(db, url) {
  const u = tidyUrl(url, url); if (!u) return null;
  return await db.prepare("SELECT i.published, i.title FROM source_items i JOIN sources s ON s.id = i.source_id WHERE i.url = ? AND s.kind IN ('media','local','unwind','world') AND i.published IS NOT NULL LIMIT 1").bind(u).first();
}

// Called every minute, eight pages at a time: media every 10 minutes, original sources every 30, state and city papers every 45, leisure titles every six hours.
export async function checkSources(db) {
  await db.batch(SOURCE_SCHEMA.map((x) => db.prepare(x)));
  const { results } = await db.prepare("SELECT * FROM sources WHERE active = 1 AND (checked_at IS NULL OR checked_at < CASE kind WHEN 'media' THEN ? WHEN 'local' THEN ? WHEN 'unwind' THEN ? WHEN 'world' THEN ? ELSE ? END) ORDER BY checked_at LIMIT 8").bind(new Date(Date.now() - MEDIA_EVERY * 60000).toISOString(), new Date(Date.now() - 45 * 60000).toISOString(), new Date(Date.now() - 360 * 60000).toISOString(), new Date(Date.now() - 360 * 60000).toISOString(), new Date(Date.now() - EVERY * 60000).toISOString()).all();
  await fillShelf(db);
  const read = await Promise.all(results.map((s) => checkSource(db, s)));
  for (const kind of ["media", "local", "unwind", "world"]) { const fresh = results.flatMap((s, n) => (s.kind === kind ? read[n]?.fresh || [] : [])); if (fresh.length) await putOnShelf(db, kind, fresh); }
  // Media headlines are kept for 45 days.
  if (new Date().getUTCMinutes() === 7) await db.prepare("DELETE FROM source_items WHERE found_at < ? AND source_id IN (SELECT id FROM sources WHERE kind != 'original')").bind(new Date(Date.now() - KEEP_DAYS * 86400000).toISOString()).run();
  if (new Date().getUTCMinutes() === 8) await tidyShelf(db);
}

// The words inside each new document. A title can hide the story: the NFAP report on Amazon and Google held the fall at TCS and Infosys.
// Only documents that our listed sources link to are read, and a refusal is respected.
const MAX_FILE = 4 * 1024 * 1024, MAX_TEXT = 300000;
const pageText = (html) => {
  const body = html.replace(/<(script|style|noscript|svg|nav|header|footer|form|aside)[\s>][\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " "), main = body.match(/<(article|main)[\s>][\s\S]*<\/\1>/i)?.[0];
  return entities((main && main.length > 800 ? main : body).replace(/<\/(p|div|li|h\d|tr|section)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ")).replace(/[ \t\r]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
};
// The time a page itself gives for when it was first published. Nothing is guessed: a date alone stays a date.
export const publishedAt = (html) => {
  const v = html.match(/"datePublished"\s*:\s*"([^"]{8,40})"/i)?.[1] || html.match(/<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|datePublished)["'][^>]*content=["']([^"']{8,40})["']/i)?.[1] || html.match(/<meta[^>]+content=["']([^"']{8,40})["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished)["']/i)?.[1];
  const m = v?.trim().match(/^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::\d\d(?:\.\d+)?)?\s*(Z|[+-]\d\d:?\d\d)?)?/);
  if (!m) return null;
  return m[2] && m[3] ? `${m[1]}T${m[2]}${m[3] === "Z" || m[3].includes(":") ? m[3] : `${m[3].slice(0, 3)}:${m[3].slice(3)}`}` : m[1];
};
export async function documentText(env, page, get = open) {
  // arXiv's own page holds only the summary, so read the paper.
  const url = String(page).replace(/^(https?:\/\/(?:www\.)?arxiv\.org)\/abs\//, "$1/pdf/"), r = await get(url); if (!r.ok) throw new Error(`The site answered ${r.status}`);
  if (Number(r.headers.get("content-length")) > MAX_FILE) throw new Error("The file is too large to read");
  const type = r.headers.get("content-type") || "", bytes = await r.arrayBuffer(); if (bytes.byteLength > MAX_FILE) throw new Error("The file is too large to read");
  if (/pdf/i.test(type) || new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-") {
    if (!env.AI) throw new Error("PDF reading is not connected");
    const late = new Promise((_, no) => setTimeout(() => no(new Error("The PDF took too long to read")), 40000));
    const x = [await Promise.race([env.AI.toMarkdown({ name: "document.pdf", blob: new Blob([bytes], { type: "application/pdf" }) }), late])].flat()[0];
    if (!x?.data || x.format === "error") throw new Error("The PDF could not be read"); return { text: x.data.slice(0, MAX_TEXT), published: null };
  }
  // Official figures often come as a spreadsheet.
  const sheet = /\.(xlsx?|csv)$/i.exec(new URL(r.url || url).pathname)?.[1]?.toLowerCase();
  if (sheet && sheet !== "csv" && env.AI) {
    const mime = sheet === "xls" ? "application/vnd.ms-excel" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", x = [await env.AI.toMarkdown({ name: `document.${sheet}`, blob: new Blob([bytes], { type: mime }) })].flat()[0];
    if (!x?.data || x.format === "error") throw new Error("The spreadsheet could not be read"); return { text: x.data.slice(0, MAX_TEXT), published: null };
  }
  if (type && !/html|text|xml/i.test(type)) throw new Error("Not a page or a PDF");
  const html = new TextDecoder().decode(bytes); return { text: pageText(html).slice(0, MAX_TEXT), published: publishedAt(html) };
}
export async function readNow(db, env, url) {
  let text = null, problem = null;
  try { text = (await documentText(env, url)).text; if (text.length < 200) { text = null; throw new Error("Little or no text on the page"); } } catch (e) { problem = String(e.message || e).slice(0, 200); }
  await db.prepare("INSERT INTO source_docs (url, text, read_at, problem) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(url) DO UPDATE SET text = ?2, read_at = ?3, problem = ?4").bind(url, text, new Date().toISOString(), problem).run();
  return { text, problem };
}
// Two documents a minute, newest first. Each is tried once.
// Usually only the last 45 minutes are checked. Once an hour the last four days are, for anything left over.
export async function readDocuments(db, env, back = new Date().getUTCMinutes() === 17 ? 4 * 86400000 : 45 * 60000) {
  const { results } = await db.prepare("SELECT DISTINCT i.url FROM sources s CROSS JOIN source_items i ON i.source_id = s.id AND i.found_at > ?1 LEFT JOIN source_docs d ON d.url = i.url WHERE i.first = 0 AND s.active = 1 AND s.kind = 'original' AND d.url IS NULL ORDER BY i.found_at DESC LIMIT 2").bind(new Date(Date.now() - back).toISOString()).all();
  await Promise.all(results.map(async ({ url }) => {
    const take = await db.prepare("INSERT OR IGNORE INTO source_docs (url, read_at) VALUES (?, ?)").bind(url, new Date().toISOString()).run(); if (!take.meta.changes) return;
    try { const { text } = await documentText(env, url); if (text.length < 200) throw new Error("Little or no text on the page"); await db.prepare("UPDATE source_docs SET text = ? WHERE url = ?").bind(text, url).run(); }
    catch (e) { await db.prepare("UPDATE source_docs SET problem = ? WHERE url = ?").bind(String(e.message || e).slice(0, 200), url).run(); }
  }));
}
// Lines that name India or a large Indian employer, so a story deep in a report is not missed.
const INDIA = /\b(India|Indians?|Bengaluru|Bangalore|Mumbai|Delhi|Hyderabad|Pune|Chennai|Gurugram|Gurgaon|Noida|TCS|Tata|Infosys|Wipro|HCL\w*|Tech Mahindra|LTI\w*|LTM|Cognizant|Reliance|Adani|HDFC|ICICI|SBI|Axis Bank|Mahindra|Larsen|Flipkart|Zomato|Swiggy|Paytm|PhonePe)\b/;
export const indiaLines = (text, most = 6) => { const out = []; for (const x of String(text || "").split(/\n|(?<=[.!?])\s+(?=[A-Z])/)) { const l = x.replace(/\s+/g, " ").trim(), at = l.search(INDIA); if (at < 0 || l.length < 15) continue; const cut = l.length > 280 ? l.slice(Math.max(0, at - 120), at + 160) : l; if (!out.includes(cut)) out.push(cut); if (out.length >= most) break; } return out; };
