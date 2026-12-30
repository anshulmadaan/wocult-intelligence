// The Today screen in Wocult Intelligence (Anshul, 29 December 2026): what went out today, the week's numbers, the goals and the one thing worth doing.
// The goals live in the desk's own database, in meta as goals, because this code is public.
import { partnersDue } from "./growth.js";
import { talksDue } from "./talks.js";
import { editionDue } from "./upper.js";
const IST = 330 * 60000, STORY = /^\/(news|posts)\/([a-z0-9-]+)$/;
const parse = (v) => { try { return JSON.parse(v); } catch { return null; } };

// The scan starts at 40 minutes past these hours, Indian time.
export function nextScan(hours, now = Date.now()) {
  const t = new Date(now + IST), day = Date.parse(t.toISOString().slice(0, 10) + "T00:00:00Z") - IST;
  const slots = [0, 1].flatMap((d) => hours.map((h) => day + d * 86400000 + (h * 60 + 40) * 60000));
  return new Date(slots.find((s) => s > now)).toISOString();
}

export async function todayData(d, hours, who = null, now = Date.now()) {
  const start = new Date(Date.parse(new Date(now + IST).toISOString().slice(0, 10) + "T00:00:00Z") - IST).toISOString();
  const { results: kept } = await d.q("SELECT key, value FROM meta WHERE key IN ('goals','numbers:visits','numbers:searches','numbers:linkedin') OR key LIKE 'numbers_error:%' OR key LIKE 'followup:%' OR key LIKE 'skip:%' OR key LIKE 'completed:%'").all();
  const m = Object.fromEntries(kept.map((r) => [r.key, r.value])), part = (k) => parse(m[`numbers:${k}`]);
  const { results: ev } = await d.q("SELECT type, count(*) AS n, max(at) AS last FROM events WHERE at >= ? AND type IN ('published','social_posted','insta_posted','reel_posted','pitched') GROUP BY type", start).all();
  const goals = parse(m.goals), signed = await d.q("SELECT count(*) AS n FROM partners WHERE stage = 'agreed'").first();
  const did = (t) => ev.find((e) => e.type === t) || { n: 0 }, v = part("visits"), s = part("searches"), l = part("linkedin");
  const week = v?.data.week, top = v?.data.top || null, share = top && week?.views ? Math.round((top.views / week.views) * 100) : null;
  const shown = (l?.data || []).filter((p) => p.at >= new Date(now - 7 * 86400000).toISOString()).map((p) => p.results.impressions || 0);
  return {
    done: { live: did("published").n, posts: did("social_posted").n + did("insta_posted").n + did("reel_posted").n, ideas: did("pitched").n, ideas_at: did("pitched").last || null, numbers_at: v?.at || null },
    next_scan: nextScan(hours, now), goals: goals && { ...goals, partners_now: signed.n },
    now: { people: week?.people ?? null, people_before: v?.data.before?.people ?? null, clicks: s?.data.week?.clicks ?? null, clicks_until: s?.data.until ?? null, linkedin: shown.length ? Math.max(...shown) : null, share },
    top: top && share >= 10 ? { ...top, share, asked: Boolean(m[`followup:${top.path}`]) } : null,
    skips: Object.fromEntries(Object.keys(m).filter((k) => k.startsWith("skip:")).map((k) => [k.slice(5), parse(m[k])])),
    partners_due: who ? await partnersDue(d, new Date(now + IST).toISOString().slice(0, 10)) : [],
    talks_due: who ? await talksDue(d, new Date(now + IST).toISOString().slice(0, 10)) : [],
    edition_due: await editionDue(d, new Date(now + IST).toISOString().slice(0, 10)),
    completed: Object.fromEntries(Object.keys(m).filter((k) => k.startsWith("completed:")).map((k) => [k.slice(10), parse(m[k])])),
    trouble: Object.keys(m).filter((k) => k.startsWith("numbers_error:")).map((k) => k.slice(14))
  };
}

// The week's most-read story, with its headline from our own website. Analytics can be fed made-up page names, so nothing from there is trusted as words.
export async function topStory(env, pages) {
  for (const p of pages) {
    const hit = STORY.exec(p.name); if (!hit) continue;
    const list = hit[1] === "news" ? env.WEBFLOW_NEWS_COLLECTION_ID : env.WEBFLOW_POSTS_COLLECTION_ID;
    const r = await fetch(`https://api.webflow.com/v2/collections/${list}/items?slug=${hit[2]}&limit=1`, { headers: { Authorization: `Bearer ${String(env.WEBFLOW_TOKEN).trim()}` } });
    const item = r.ok && (await r.json()).items?.find((i) => i.fieldData?.slug === hit[2]);
    if (item?.fieldData.name) return { path: p.name, title: String(item.fieldData.name).slice(0, 200), views: p.views, people: p.people, url: `https://www.wocult.com${p.name}` };
  }
  return null;
}

// Asks the desk for a follow-up to the week's most-read story. It comes back as an idea by email; nothing is written until an editor picks it.
export async function askFollowUp(d, who, path) {
  const v = parse((await d.q("SELECT value FROM meta WHERE key = 'numbers:visits'").first())?.value), top = v?.data.top, now = new Date().toISOString();
  if (!top || top.path !== path) return false;
  const first = await d.q("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING", `followup:${path}`, JSON.stringify({ who, at: now })).run();
  if (!first.meta.changes) return false;
  const s = await d.q("INSERT INTO stories (created_at, updated_at, section, kind, title, angle, source_name, source_url, story_time, status, chosen_by, chosen_at) VALUES (?1, ?1, 'News brief', 'brief', ?2, ?3, 'Wocult', ?4, 'Follow-up to our own story', 'work_requested', ?5, ?1) RETURNING id",
    now, `Follow-up: ${top.title}`, "This is a follow-up to our most-read story of the week, not a new version of it. Read our story first, then look for what has changed since or for the question it leaves readers with.", top.url, who).first();
  await d.log(s.id, who, "note", "Please send one sharp follow-up idea to our own story, linked as the source. It must stand on something new: a development, a document, a reply, or a question our readers are left with. If nothing new and true can be found, say so plainly instead of stretching it.");
  await d.wake().catch(() => {});
  return true;
}

// Drops one thing from the Today list, or puts it back (Anshul, 29 December 2026). A post is kept as it is and its live story is not touched.
// LinkedIn or Instagram can also be ruled out before any post is made (Anshul, 30 December 2026). Instagram covers the post and the reel. Any time
// set for it is cancelled and the desk makes nothing more for it, until an editor brings it back or starts work on it again.
// What a guest sent in is never touched either. A post that is changed later, or a guest who writes again, comes back to the list.
const TABLES = { linkedin: "social", instagram: "instagram" };
export async function skip(d, who, kind, id, back) {
  if (!["linkedin", "instagram", "podcast", "writer"].includes(kind) || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return false;
  const key = `skip:${kind}:${id}`, note = (type) => (TABLES[kind] ? d.log(Number(id), who, type, kind) : null);
  if (back) { const r = await d.q("DELETE FROM meta WHERE key = ?", key).run(); if (r.meta.changes) await note("post_brought_back"); if (r.meta.changes && TABLES[kind]) await d.wake().catch(() => {}); return !!r.meta.changes; }
  let version = 0;
  if (TABLES[kind]) { const s = await d.plans.near(await d.story(Number(id))), row = s && await d.social(s.id, kind); if (!s || ["posting", "posted", "post_unsure"].includes(row?.status)) return false; version = row?.version || 0; }
  await d.setMeta(key, JSON.stringify({ who, at: new Date().toISOString(), version })); await note("post_dropped");
  if (TABLES[kind]) for (const net of kind === "instagram" ? ["instagram", "reel"] : ["linkedin"]) await d.plans.cancel(Number(id), net, who);
  return true;
}

// Marks something as finished, or takes that back (Anshul, 29 December 2026). A post counts as posted from then on, so the desk will not send it again.
// For a guest's work it only says that an editor has dealt with it. A web story is finished by publishing it, which needs the code, so it is not here.
export async function complete(d, who, kind, id, back) {
  if (!["linkedin", "instagram", "podcast", "writer"].includes(kind) || !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return false;
  const key = `completed:${kind}:${id}`, at = new Date().toISOString(), table = TABLES[kind], sent = `${kind === "linkedin" ? "social" : "insta"}_post:${id}`;
  if (back) {
    const was = parse((await d.q("SELECT value FROM meta WHERE key = ?", key).first())?.value); if (!was) return false;
    if (table) {
      const r = await d.q(`UPDATE ${table} SET status = ?, updated_at = ? WHERE story_id = ? AND version = ? AND status = 'posted'`, was.was, at, Number(id), was.version).run(); if (!r.meta.changes) return false;
      if (was.noted) await d.q("DELETE FROM meta WHERE key = ?", sent).run();
      await d.log(Number(id), who, "post_reopened", kind);
    }
    await d.q("DELETE FROM meta WHERE key = ?", key).run(); return true;
  }
  const note = { who, at };
  if (table) {
    const row = await d.q(`SELECT version, status FROM ${table} WHERE story_id = ? AND status IN ('with_editors','post_unsure')`, Number(id)).first(); if (!row) return false;
    const r = await d.q(`UPDATE ${table} SET status = 'posted', updated_at = ? WHERE story_id = ? AND version = ? AND status = ?`, at, Number(id), row.version, row.status).run(); if (!r.meta.changes) return false;
    const mine = await d.q("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING", sent, JSON.stringify({ who })).run();
    Object.assign(note, { was: row.status, version: row.version, noted: !!mine.meta.changes }); await d.log(Number(id), who, "post_completed", kind);
  }
  await d.setMeta(key, JSON.stringify(note)); await d.q("DELETE FROM meta WHERE key = ?", `skip:${kind}:${id}`).run();
  return true;
}
