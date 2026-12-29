// Reads Wocult's own results, once a day: website visits, Google searches, and what LinkedIn and Instagram posts did (Anshul, 29 December 2026).
// It only reads. Each part is kept separately, so one that fails never hides the others. Put anything in meta as numbers_now to read at once.
import { googleToken } from "./firestore.js";
import { topStory } from "./today.js";
import { bufferReady, wocultPage, postResults } from "./buffer.js";

const SCOPES = "https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly";
const PROPERTY = "529936944", SITES = ["https://www.wocult.com/", "sc-domain:wocult.com", "https://wocult.com/"];

async function google(env, url, body) {
  const r = await fetch(url, { ...(body && { method: "POST", body: JSON.stringify(body) }), headers: { Authorization: `Bearer ${await googleToken(env, SCOPES)}`, "Content-Type": "application/json" } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Google said ${r.status}: ${String(d.error?.message || "no reason given").slice(0, 300)}`);
  return d;
}
const report = async (env, body) => ((await google(env, `https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}:runReport`, body)).rows || [])
  .map((r) => ({ name: (r.dimensionValues || []).map((x) => x.value), n: r.metricValues.map((x) => Number(x.value)) }));

export async function visits(env) {
  const dateRanges = [{ startDate: "7daysAgo", endDate: "yesterday", name: "week" }, { startDate: "14daysAgo", endDate: "8daysAgo", name: "before" }];
  const m = (...n) => n.map((name) => ({ name })), top = (dimension, limit) => ({ dateRanges: dateRanges.slice(0, 1), dimensions: [{ name: dimension }], metrics: m("screenPageViews", "activeUsers"), orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }], limit });
  const [totals, pages, from] = [await report(env, { dateRanges, metrics: m("activeUsers", "sessions", "screenPageViews") }), await report(env, top("pagePath", 15)), await report(env, top("sessionDefaultChannelGroup", 8))];
  const days = (await report(env, { dateRanges: [{ startDate: "28daysAgo", endDate: "yesterday" }], dimensions: [{ name: "date" }], metrics: m("activeUsers"), orderBys: [{ dimension: { dimensionName: "date" } }], limit: 40 })).map((r) => [r.name[0].replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3"), r.n[0]]);
  const row = (k) => { const n = totals.find((t) => t.name.includes(k))?.n || [0, 0, 0]; return { people: n[0], visits: n[1], views: n[2] }; };
  const list = (rows) => rows.map((r) => ({ name: r.name[0], views: r.n[0], people: r.n[1] }));
  return { week: row("week"), before: row("before"), days, top: await topStory(env, list(pages)).catch(() => null), pages: list(pages), from: list(from) };
}

export async function searches(env, now = Date.now()) {
  const mine = ((await google(env, "https://www.googleapis.com/webmasters/v3/sites")).siteEntry || []).map((s) => s.siteUrl), site = SITES.find((s) => mine.includes(s));
  if (!site) throw new Error("Search Console does not list wocult.com for this login yet.");
  // Google's search figures are complete about three days late.
  const day = (n) => new Date(now - n * 86400000).toISOString().slice(0, 10), ask = async (from, to, dimensions, rowLimit) => ((await google(env, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, { startDate: day(from), endDate: day(to), ...(dimensions && { dimensions }), rowLimit })).rows || [])
    .map((r) => ({ ...(r.keys && { name: r.keys[0] }), clicks: r.clicks, shown: r.impressions, place: Math.round(r.position * 10) / 10 }));
  const none = { clicks: 0, shown: 0, place: 0 };
  const days = (await ask(30, 3, ["date"], 40)).map((r) => [r.name, r.clicks]);
  return { site, until: day(3), days, week: (await ask(9, 3, null, 1))[0] || none, before: (await ask(16, 10, null, 1))[0] || none, words: await ask(30, 3, ["query"], 20), pages: await ask(30, 3, ["page"], 40) };
}

export async function posts(env, network) {
  const page = await wocultPage(env, network);
  return (await postResults(env, page, 20)).map((p) => ({ id: p.id, at: p.dueAt, text: String(p.text || "").slice(0, 120), read: p.metricsUpdatedAt || null, results: Object.fromEntries((p.metrics || []).map((m) => [m.type, m.value])) }));
}

export async function readNumbers(env, { meta, setMeta, q }) {
  const day = new Date(Date.now() + 330 * 60000), today = day.toISOString().slice(0, 10), force = await meta("numbers_now");
  if (!force && (day.getUTCHours() < 6 || (await meta("numbers_day")) === today)) return;
  // Marked first, so a day that fails is not tried again every minute.
  await setMeta("numbers_day", today); if (force) await q("DELETE FROM meta WHERE key = 'numbers_now'").run();
  const parts = { visits: () => visits(env), searches: () => searches(env), ...(bufferReady(env) && { linkedin: () => posts(env, "linkedin"), instagram: () => posts(env, "instagram") }) };
  for (const [name, get] of Object.entries(parts)) {
    try { await setMeta(`numbers:${name}`, JSON.stringify({ at: new Date().toISOString(), data: await get() })); await q("DELETE FROM meta WHERE key = ?", `numbers_error:${name}`).run(); }
    catch (e) { await setMeta(`numbers_error:${name}`, `${new Date().toISOString()} ${String(e.message).slice(0, 400)}`); }
  }
  // One line a day, so the road to June can be seen as well as measured.
  const got = async (k) => JSON.parse((await meta(`numbers:${k}`)) || "null")?.data, v = await got("visits"), g = await got("searches"), l = (await got("linkedin")) || [], old = JSON.parse((await meta("numbers_hist")) || "[]"), week = new Date(Date.now() - 7 * 86400000).toISOString();
  const line = { day: today, people: v?.week.people ?? null, clicks: g?.week.clicks ?? null, linkedin: l.filter((p) => p.at >= week).reduce((m, p) => Math.max(m, p.results.impressions || 0), 0), share: v?.top && v.week.views ? Math.round((v.top.views / v.week.views) * 100) : null };
  await setMeta("numbers_hist", JSON.stringify([...old.filter((x) => x.day !== today), line].slice(-220))); await setMeta("titles_due", "1");
}
