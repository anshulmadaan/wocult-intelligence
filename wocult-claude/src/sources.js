// Original sources: the ministries, regulators, courts, researchers and companies that news comes from.
// Plain code reads each page about every half hour and notes anything new. Claude is not involved.
import { httpUrl } from "./lib.js";

export const SOURCE_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS sources (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, url TEXT NOT NULL UNIQUE, what TEXT, why TEXT, active INTEGER DEFAULT 1, added_at TEXT NOT NULL, checked_at TEXT, ok_at TEXT, fails INTEGER DEFAULT 0, problem TEXT)",
  "CREATE TABLE IF NOT EXISTS source_items (source_id INTEGER NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, published TEXT, found_at TEXT NOT NULL, first INTEGER DEFAULT 0, PRIMARY KEY (source_id, key))",
  "CREATE INDEX IF NOT EXISTS source_items_found ON source_items (found_at)"
];
const EVERY = 30, NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', hellip: "..." };
const plain = (v) => String(v || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ").replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { try { return e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NAMED[e.toLowerCase()] ?? m; } catch { return " "; } }).replace(/\s+/g, " ").trim().slice(0, 300);
const tidyUrl = (href, base) => { try { const u = new URL(plain(href), base); u.hash = ""; for (const k of [...u.searchParams.keys()]) if (/^utm_/.test(k)) u.searchParams.delete(k); return u.href.slice(0, 900); } catch { return ""; } };

// Routine notices and page furniture that are never a story.
const ROUTINE = /^(appeal no|money market operations|result of .*auction|government stock|auction of|reserve money|adjudication order|ex-parte|exemption order|final order in|judgment dated)|privacy|cookie|terms (and|&) conditions|sell or share my|opens? in (a )?new|disclaimer|subscribe to/i;
const isFeed = (text) => /<(rss|feed|rdf:RDF)[\s>]/i.test(text.slice(0, 3000));

// Reads a news feed, or the headlines linked from an ordinary page.
export function readItems(text, base) {
  const out = new Map(), add = (key, item) => { if (item.title && !ROUTINE.test(item.title) && httpUrl(item.url) && !out.has(key)) out.set(key, { key, ...item }); };
  if (isFeed(text)) {
    for (const m of text.matchAll(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi)) {
      const x = m[0], tag = (t) => x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i"))?.[1], at = Date.parse(plain(tag("pubDate") || tag("published") || tag("dc:date") || tag("updated")));
      const url = tidyUrl(plain(tag("link")) || x.match(/<link[^>]*href="([^"]+)"/i)?.[1] || "", base);
      add(url, { title: plain(tag("title")), url, published: Number.isNaN(at) ? null : new Date(at).toISOString() });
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

export async function fetchItems(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { "User-Agent": "Mozilla/5.0 (compatible; WocultDesk/1.0; +https://www.wocult.com)", Accept: "text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "en-IN,en;q=0.9" } });
  if (!r.ok) throw new Error(`The site answered ${r.status}`);
  const text = (await r.text()).slice(0, 1500000), items = readItems(text, r.url || url);
  // Some feeds hold only the last hour or two, so an empty feed is normal. An empty page is not.
  if (!items.length && !isFeed(text)) throw new Error("No headlines could be read on this page");
  return items;
}

export async function checkSource(db, s) {
  const t = new Date().toISOString();
  // Marked first, so two checks never read the same page.
  const take = await db.prepare("UPDATE sources SET checked_at = ? WHERE id = ? AND checked_at IS ?").bind(t, s.id, s.checked_at).run();
  if (!take.meta.changes) return null;
  try {
    const items = await fetchItems(s.url), first = s.ok_at ? 0 : 1;
    // Everything on the page at the first visit is old news, so it is kept but not reported.
    if (items.length) await db.batch(items.map((i) => db.prepare("INSERT OR IGNORE INTO source_items (source_id, key, title, url, published, found_at, first) VALUES (?,?,?,?,?,?,?)").bind(s.id, i.key.slice(0, 900), i.title, i.url, i.published, t, first)));
    await db.prepare("UPDATE sources SET ok_at = ?, fails = 0, problem = NULL WHERE id = ?").bind(t, s.id).run();
    return items;
  } catch (e) { await db.prepare("UPDATE sources SET fails = fails + 1, problem = ? WHERE id = ?").bind(String(e.message || e).slice(0, 200), s.id).run(); return null; }
}

// Called every minute. Four pages at a time is enough to read 120 sources every half hour.
export async function checkSources(db) {
  await db.batch(SOURCE_SCHEMA.map((x) => db.prepare(x)));
  const { results } = await db.prepare("SELECT * FROM sources WHERE active = 1 AND (checked_at IS NULL OR checked_at < ?) ORDER BY checked_at LIMIT 4").bind(new Date(Date.now() - EVERY * 60000).toISOString()).all();
  await Promise.all(results.map((s) => checkSource(db, s)));
}
