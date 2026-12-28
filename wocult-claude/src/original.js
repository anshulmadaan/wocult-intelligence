// Original ideas: stories that start from a document, data or an official page, not from a media house (Anshul, 28 December 2026).
import { WORK, alike, mediaItems, weights, words } from "./radar.js";
import { indiaLines } from "./sources.js";
import { siteOf } from "./sites.js";

// These are on the source list because they are useful, but they report news themselves, so a story from them is not original.
const REPORTS_NEWS = ["barandbench.com", "livelaw.in", "livelawbiz.com", "newsonair.gov.in", "indiaartreview.com", "earthsky.org", "ndtv.com", "indiatimes.com", "livemint.com", "business-standard.com", "thehindu.com", "thehindubusinessline.com", "indianexpress.com", "financialexpress.com", "hindustantimes.com", "moneycontrol.com", "businesstoday.in", "indiatoday.in", "news18.com", "theprint.in", "thewire.in", "scroll.in", "deccanherald.com", "reuters.com", "bloomberg.com", "bbc.com", "bbc.co.uk", "cnn.com", "cnbc.com", "ft.com", "wsj.com", "nytimes.com", "theguardian.com", "forbes.com", "fortune.com", "peoplematters.in", "hrkatha.com", "curlytales.com", "medianama.com", "inc42.com", "yourstory.com", "entrackr.com", "wikipedia.org", "reddit.com", "quora.com"];
const under = (host, list) => list.some((h) => host === h || host.endsWith(`.${h}`));
const hostOf = (url) => { try { return siteOf(new URL(url)); } catch { return ""; } };
export async function reportsNews(db, url) {
  const host = hostOf(url); if (!host || under(host, REPORTS_NEWS)) return true;
  const { results } = await db.prepare("SELECT url FROM sources WHERE kind IN ('media','local','unwind')").all();
  // Some papers publish their feed on a shared service, which says nothing about the page itself.
  return results.some((r) => { const h = hostOf(r.url).replace(/^(feeds?|rss)\./, ""); return h.includes(".") && !/google|feedburner|feedspot/.test(h) && (host === h || host.endsWith(`.${h}`)); });
}

const DAYS = 21, STUDY_DAYS = 75, MOST = 60, day = 86400000;
// A name that holds the word India says nothing about what the document is about.
const NAMES = /Reserve Bank of India|(All India|Indian?) (Financial|Overseas) (Institutions?|Bank)|Embassy( and Consulates)? in India|Supreme Court of India|Government of India/gi;
// What our original sources published in three weeks that no media feed we read has run and we have not sent.
// Things already on a page when we began to watch it count too, if the page gives a recent date. A study can wait longer than an order.
export async function untold(db) {
  const since = new Date(Date.now() - DAYS * day).toISOString();
  const { results } = await db.prepare("SELECT i.rowid AS item, s.name AS source, i.title, i.url, i.published, i.found_at, substr(d.text, 1, 60000) AS text FROM sources s CROSS JOIN source_items i ON i.source_id = s.id AND i.found_at > ?1 LEFT JOIN source_docs d ON d.url = i.url WHERE s.active = 1 AND s.kind = 'original' AND (i.first = 0 OR i.published > ?2) ORDER BY coalesce(i.published, i.found_at) DESC LIMIT 1500").bind(since, new Date(Date.now() - STUDY_DAYS * day).toISOString()).all();
  const seen = new Set(), pool = results.filter((i) => !seen.has(i.url) && seen.add(i.url) && !under(hostOf(i.url), REPORTS_NEWS)); if (!pool.length) return [];
  const mine = (await db.prepare("SELECT title, source_url FROM stories WHERE created_at > ?").bind(new Date(Date.now() - 30 * day).toISOString()).all()).results;
  const media = await mediaItems(db, 24 * 7), idf = weights([...media, ...pool].map((i) => i.title)), where = new Map();
  media.forEach((m, n) => { for (const w of words(m.title)) { const l = where.get(w); if (l) l.push(n); else where.set(w, [n]); } });
  const told = (i) => { const count = new Map(); for (const w of words(i.title)) for (const n of where.get(w) || []) count.set(n, (count.get(n) || 0) + 1); return [...count].some(([n, c]) => c > 1 && alike(i.title, media[n].title, idf) >= 0.5); };
  const each = new Map();
  return pool.map((i) => { const india = indiaLines(`${i.title}.\n${i.text || ""}`.replace(NAMES, ""), 4), work = WORK.test(i.title) || WORK.test((i.text || "").slice(0, 1500)); return { ...i, india, score: (india.length ? 2 : 0) + (work ? 2 : 0) }; })
    .filter((i) => i.score && !mine.some((s) => s.source_url === i.url || alike(i.title, s.title, idf) >= 0.5) && !told(i))
    .sort((a, b) => b.score - a.score)
    .filter((i) => { const n = (each.get(i.source) || 0) + 1; each.set(i.source, n); return n <= 10; }).slice(0, MOST);
}
