// Websites the editors allow our own reader to open during a scan. Claude asks nobody for permission:
// it calls desk_read_page, and a page on a website that is not allowed yet is noted here for the next ideas email.
// Only a tap by an editor allows a website. A website that refuses our reader is left alone.
import { need } from "./lib.js";
import { documentText, HEADERS } from "./sources.js";

const START = ["ndtv.com", "economictimes.indiatimes.com", "livemint.com", "business-standard.com"];
export const SITE_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS sites (host TEXT PRIMARY KEY, status TEXT NOT NULL, why TEXT, sample TEXT, asked_at TEXT NOT NULL, answered_at TEXT, answered_by TEXT, ok_at TEXT, problem TEXT, told INTEGER DEFAULT 0)",
  // Anshul allowed these four on 27 December 2026. A later change by an editor is kept.
  `INSERT OR IGNORE INTO sites (host, status, asked_at, answered_at, answered_by) VALUES ${START.map((h) => `('${h}', 'allowed', '2026-12-27T04:11:00.000Z', '2026-12-27T04:11:00.000Z', 'ash')`).join(", ")}`
];

// A public website by name, over https. Never an IP address, a port, a sign-in in the address, or an internal name.
export function publicPage(value) {
  let u; try { u = new URL(String(value)); } catch { return null; }
  if (u.protocol === "http:") u.protocol = "https:";
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.href.length > 900) return null;
  if (!/^(?=.{4,120}$)([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(u.hostname) || /(^|\.)(local|localhost|internal|test|invalid|workers\.dev|wocult\.com)$/.test(u.hostname)) return null;
  u.hash = ""; return u;
}
export const siteOf = (u) => u.hostname.replace(/^(www|m|amp)\./, "");
// Allowing ndtv.com also allows profit.ndtv.com, but never fakendtv.com.
// Other addresses of a publication the editors have already answered for, so they are not asked twice.
const SAME = { "economictimes.com": "economictimes.indiatimes.com", "timesofindia.com": "timesofindia.indiatimes.com", "mathrubhumi.com": "english.mathrubhumi.com" }, MAX_ASKED = 5;
const covering = (host) => { const p = host.split("."); return p.slice(0, -1).map((_, i) => p.slice(i).join(".")); };
async function rule(db, host) {
  const names = covering(host).flatMap((h) => (SAME[h] ? [h, SAME[h]] : [h])), { results } = await db.prepare(`SELECT * FROM sites WHERE host IN (${names.map(() => "?").join(",")})`).bind(...names).all();
  return results.sort((a, b) => b.host.length - a.host.length)[0] || null;
}

// Follows a redirect only while it stays on a website the editors allow.
async function openAllowed(db, start) {
  let u = start;
  for (let i = 0; i < 5; i++) {
    const r = await fetch(u.href, { redirect: "manual", signal: AbortSignal.timeout(20000), headers: HEADERS });
    if (![301, 302, 303, 307, 308].includes(r.status)) return r;
    u = publicPage(new URL(r.headers.get("location") || "", u).href);
    if (!u || (await rule(db, siteOf(u)))?.status !== "allowed") throw new Error("The page sends readers on to a different website");
  }
  throw new Error("The page keeps redirecting");
}

export async function readPage(db, env, url, why = "") {
  const u = publicPage(url); need(u, "Give the full https address of a public web page.");
  const host = siteOf(u), t = new Date().toISOString(), s = await rule(db, host);
  if (s?.status !== "allowed") {
    if (!s) {
      // One scan may ask the editors for five new websites at most (Anshul, 27 December 2026).
      const asked = await db.prepare("SELECT count(*) AS n FROM sites WHERE status = 'asked' AND asked_at > ?").bind(new Date(Date.now() - 3600000).toISOString()).first();
      if (asked.n >= MAX_ASKED) return { read: false, website: host, reason: "Not allowed yet, and the editors have already been asked for five new websites in this scan, so this one was not noted. In a scan, carry on without this page and ask for no more websites. When you are drafting a story an editor has chosen, open the page with your own web tool (WebFetch) instead: a draft must be checked at its source." };
    }
    if (!s) await db.prepare("INSERT OR IGNORE INTO sites (host, status, why, sample, asked_at) VALUES (?, 'asked', ?, ?, ?)").bind(host, String(why).slice(0, 160), u.href, t).run();
    return { read: false, website: host, reason: s?.status === "no" ? "The editors chose not to allow this website." : "Not allowed yet. The editors will be asked in the ideas email. In a scan, carry on without this page. When you are drafting a story an editor has chosen, open the page with your own web tool (WebFetch) instead: a draft must be checked at its source." };
  }
  try {
    const x = await documentText(env, u.href, () => openAllowed(db, u)); if (x.text.length < 200) throw new Error("Little or no text on the page");
    await db.prepare("UPDATE sites SET ok_at = ?, problem = NULL WHERE host = ?").bind(t, s.host).run();
    return { read: true, website: host, ...x };
  } catch (e) {
    const problem = String(e.message || e).slice(0, 200);
    await db.prepare("UPDATE sites SET problem = ? WHERE host = ?").bind(problem, s.host).run();
    return { read: false, website: host, reason: `This website is allowed, but the page could not be read: ${problem}.` };
  }
}

// Each website is asked about in one email only (Anshul, 28 December 2026). `told` is 1 once that email has gone.
// Later emails only say how many still wait, with a link to the list.
export const answerSite = (db, host, status, who, onlyWaiting = false) => db.prepare(`UPDATE sites SET status = ?, answered_at = ?, answered_by = ?, problem = NULL, told = 0 WHERE host = ?${onlyWaiting ? " AND status = 'asked'" : ""} RETURNING *`).bind(status, new Date().toISOString(), who, host).first();
export const sitesToAsk = async (db) => (await db.prepare("SELECT * FROM sites WHERE status = 'asked' AND told = 0 ORDER BY asked_at LIMIT 15").all()).results;
export const sitesWaiting = async (db) => (await db.prepare("SELECT count(*) AS n FROM sites WHERE status = 'asked' AND told = 1").first()).n;
export const sitesAsked = (db, hosts) => db.batch(hosts.map((h) => db.prepare("UPDATE sites SET told = 1 WHERE host = ? AND status = 'asked'").bind(h)));
export const siteAnswer = (db, host) => db.prepare("SELECT * FROM sites WHERE host = ? AND status != 'asked'").bind(host).first();
export const sitesRefusing = async (db) => (await db.prepare("SELECT * FROM sites WHERE status = 'allowed' AND problem IS NOT NULL AND ok_at IS NULL AND told = 0 ORDER BY host LIMIT 8").all()).results;
