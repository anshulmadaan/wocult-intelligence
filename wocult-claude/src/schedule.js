// Scheduling (Anshul, 30 December 2026): a story, a LinkedIn post or an Instagram post can wait for a chosen day and time.
// An editor gives the 6-digit code when setting the time, and it covers exactly what was on the page. The code is never kept.
// The plan is signed with the Worker's own key, so nobody can make or change one without a right code. If the draft or post
// changes, goes on hold or is dropped, the plan ends and both editors are told. Instagram is posted by hand, so there it is a reminder.
import { escapeHtml } from "./lib.js";
import { ownForCalendar } from "./own.js";

export const PLAN_SCHEMA = ["CREATE TABLE IF NOT EXISTS schedule (story_id INTEGER NOT NULL, net TEXT NOT NULL, version INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, picks TEXT NOT NULL DEFAULT '{}', who TEXT NOT NULL, at TEXT NOT NULL, sig TEXT NOT NULL, url TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'waiting', said TEXT NOT NULL DEFAULT '', changed_at TEXT NOT NULL, PRIMARY KEY (story_id, net))"];
// Passed to publish and postSocial in place of a typed code. A form can only ever send words, so it can never be this.
export const AGREED = Symbol("an editor gave the code when setting the time");
export const THING = { story: "the story", linkedin: "LinkedIn", instagram: "the Instagram reminder", reel: "the reel reminder" };
const MIN = 60000, IST = { timeZone: "Asia/Kolkata" }, LATE = 3 * 60 * MIN;
const now = () => new Date().toISOString();

export function sayWhen(at, from = Date.now()) {
  const t = new Date(at), key = (x) => new Date(x).toLocaleDateString("en-CA", IST), clock = t.toLocaleTimeString("en-GB", { ...IST, hour: "numeric", minute: "2-digit", hour12: true }).toLowerCase().replace(":00", "");
  const day = key(t) === key(from) ? "today" : key(t) === key(from + 86400000) ? "tomorrow" : t.toLocaleDateString("en-GB", { ...IST, weekday: "long", day: "numeric", month: "long" });
  return `${day} at ${clock}`;
}
// Indian time, from a date box and a time box.
export function readWhen(day, time, from = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || "") || !/^\d{2}:\d{2}/.test(time || "")) return { wrong: "Pick a date and a time." };
  const at = Date.parse(`${day}T${time.slice(0, 5)}:00+05:30`);
  if (!at || new Date(at + 330 * MIN).toISOString().slice(0, 10) !== day) return { wrong: "That date does not exist. Pick another." };
  if (at < from + MIN) return { wrong: "That time has already passed. Pick a later one." };
  if (at > from + 60 * 86400000) return { wrong: "Pick a time within the next 60 days." };
  return { at: new Date(at).toISOString() };
}

const local = (at) => new Date(Date.parse(at) + 330 * MIN).toISOString();
// The date and time boxes. With a "now" button name, an editor chooses between now and later, and one button does either.
export function whenBox({ nowWords = "", laterWords, plan, form, note = "" }) {
  const later = nowWords ? (form ? form.get("when") === "later" : Boolean(plan)) : true, value = (k, from) => escapeHtml(String(form?.get(k) ?? (plan ? from(local(plan.at)) : "")).slice(0, 10));
  const day = value("day", (x) => x.slice(0, 10)), time = value("time", (x) => x.slice(11, 16)), today = local(now()).slice(0, 10), last = local(new Date(Date.now() + 60 * 86400000).toISOString()).slice(0, 10);
  const pick = (v, on, words) => `<label class="pick"><input type="radio" name="when" value="${v}" id="${v}"${on ? " checked" : ""}><span>${words}</span></label>`;
  return `<fieldset id="schedule"><legend>${nowWords ? "When?" : "Day and time"}</legend>${nowWords ? pick("now", !later, nowWords) + pick("later", later, laterWords) : '<input type="hidden" name="when" value="later">'}<div id="times" style="display:flex;gap:12px;flex-wrap:wrap"><div style="flex:1 1 180px"><label for="day" style="margin-top:8px">Day</label><input id="day" name="day" type="date" min="${today}" max="${last}" value="${day}"></div><div style="flex:1 1 140px"><label for="time" style="margin-top:8px">Time, in India</label><input id="time" name="time" type="time" value="${time}"></div></div>${note ? `<p style="margin:8px 0 0;font-size:14px;color:#6B665F">${note}</p>` : ""}</fieldset>`;
}
// Shows the boxes only when they are needed and keeps the button's words true. Without it, the page still works.
export const whenScript = (button, nowWords, laterWords) => `;(()=>{const g=i=>document.getElementById(i),b=g(${JSON.stringify(button)}),l=g("later"),set=()=>{if(!l)return;g("times").hidden=!l.checked;g("times").style.display=l.checked?"flex":"none";if(b)b.textContent=l.checked?${JSON.stringify(laterWords)}:${JSON.stringify(nowWords)}};document.querySelectorAll('[name=when]').forEach(x=>x.addEventListener("change",set));set()})();`;
export const planBox = (plan, name, words) => (plan ? `<div role="status" style="background:#fff;border:1px solid #2E2E30;border-radius:4px;padding:4px 18px 18px;margin:22px 0"><p><b>${words} ${escapeHtml(sayWhen(plan.at))}.</b> ${escapeHtml(name)} set this.</p><form method="post"><button name="do" value="unschedule" formnovalidate style="background:#fff;border:1px solid #6B665F;margin-top:0">Cancel the schedule</button></form></div>` : "");

// d is the desk. net is story, linkedin, instagram or reel.
export function makePlans(d, { PEOPLE, NETWORKS, BASE, same, codeOk, windowLink }) {
  const { q } = d;
  const words = (net) => (net === "story" ? "Story" : net === "reel" ? "Reel" : NETWORKS[net].name);
  const of = (id, net = "story") => q("SELECT * FROM schedule WHERE story_id = ? AND net = ? AND state IN ('waiting','going')", id, net).first();
  // What the code covers. A new picture, word or version no longer matches.
  const post = (p) => p && [p.angle, p.headline, p.text, p.format, p.given || null, p.video?.key || null];
  const sign = async (r, print) => d.sign("plan", r.story_id, r.net, r.version, r.n, r.picks, r.who, r.at, JSON.stringify(print));
  const tell = async (subject, id, title, body, people, words2 = "Open the story window") => d.mail(subject, async (w) => `<p class="m" style="margin:0 0 6px">#${id}</p><h1>${escapeHtml(title)}</h1>${body}<p style="margin:18px 0 0"><a href="${BASE + await windowLink(d, id, w)}" style="display:inline-block;padding:12px 18px;background:#FFC500;color:#2E2E30;font-weight:700;text-decoration:none">${words2}</a></p>`, people).catch(() => ({}));
  const others = (who) => Object.keys(PEOPLE).filter((w) => w !== who);
  const end = (r, state, said = "") => q("UPDATE schedule SET state = ?, said = ?, changed_at = ? WHERE story_id = ? AND net = ? AND at = ? AND state IN ('waiting','going')", state, said, now(), r.story_id, r.net, r.at).run();

  // A story with a time set counts as nearly live, so its LinkedIn and Instagram posts can be made ahead. any: also after that time was cancelled.
  async function near(s, any = false) {
    if (!s || s.status === "published") return s;
    const r = await q(`SELECT url, at FROM schedule WHERE story_id = ? AND net = 'story' AND url != ''${any ? "" : " AND state IN ('waiting','going')"}`, s.id).first();
    return r && s.status !== "passed" ? { ...s, live_url: r.url, published_at: r.at, planned: r.at } : null;
  }

  async function make(id, net, { version, n = 0, picks = {}, who, code, ajay, day, time }) {
    const no = (reason) => ({ ok: false, reason }), t = readWhen(day, time), s = await d.story(id); if (t.wrong) return no(t.wrong); if (!s) return no("This story could not be found.");
    let print, url = "", title = s.title;
    if (net === "story") {
      if (s.status !== "with_editors" || s.version !== version) return no(s.status === "published" ? "This story is already live." : "This is not the latest draft. Use the newest email for this story.");
      const waiting = await d.holdOf(id); if (waiting) return no(`This story is on hold until ${waiting.company} replies. Take it off hold first.`);
      const wrong = await codeOk(code, s.wrong_codes, () => q("UPDATE stories SET wrong_codes = wrong_codes + 1 WHERE id = ?", id).run()); if (wrong) { await d.log(id, who, "wrong_code"); return no(wrong); }
      if (s.legal && !ajay) return no("This is a legal story. Confirm that Ajay has cleared it, then give the code again.");
      const ready = await d.asEmailed(s); if (!ready.ok) return ready;
      url = `https://www.wocult.com/${s.collection === "news" ? "news" : "posts"}/${ready.fields.slug}`; print = [s.hash];
      title = (await d.headlines(id, version))[Number(picks.headline) || 0] || ready.fields.name;
    } else {
      const row = await d.social(id, net), p = JSON.parse(row?.posts || "[]")[n], status = net === "reel" ? "video_ready" : "with_editors";
      if (!p || row.version !== version || row.status !== status) return no(["posting", "posted", "post_unsure"].includes(row?.status) ? "This has already been posted." : "This has moved on. Use the newest email for it.");
      const live = s.status === "published", first = live ? null : await of(id);
      if (!live && !first) return no("The story is not live and has no time set. Set the story's time first.");
      if (first && Date.parse(t.at) < Date.parse(first.at) + 5 * MIN) return no(`The story goes live ${sayWhen(first.at)}. Pick a time at least five minutes after that.`);
      if (net === "linkedin") { const key = `${NETWORKS[net].log}_wrong:${id}`, had = Number((await d.meta(key)) || 0), wrong = await codeOk(code, had, () => d.setMeta(key, had + 1)); if (wrong) { await d.log(id, who, "wrong_code"); return no(wrong); } }
      print = post(p);
    }
    const r = { story_id: id, net, version, n, picks: JSON.stringify(picks), who, at: t.at }, had = await of(id, net);
    const done = await q("INSERT INTO schedule (story_id, net, version, n, picks, who, at, sig, url, state, said, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', '', ?) ON CONFLICT(story_id, net) DO UPDATE SET version = excluded.version, n = excluded.n, picks = excluded.picks, who = excluded.who, at = excluded.at, sig = excluded.sig, url = excluded.url, state = 'waiting', said = '', changed_at = excluded.changed_at WHERE state != 'going'",
      id, net, version, n, r.picks, who, t.at, await sign(r, print), url, now()).run();
    if (!done.meta.changes) return no("This is going out right now, so the time was not changed.");
    if (net !== "story") await d.undrop(id, net);
    await d.log(id, who, "scheduled", `${words(net)}: ${t.at}`);
    // A post that would now come before its story loses its time.
    let moved = "";
    if (net === "story") { const { results } = await q("SELECT * FROM schedule WHERE story_id = ? AND net != 'story' AND state = 'waiting' AND at < ?", id, new Date(Date.parse(t.at) + 5 * MIN).toISOString()).all(); for (const x of results) await end(x, "cancelled", "The story was moved to a later time"); if (results.length) moved = `${results.map((x) => words(x.net)).join(" and ")} had an earlier time, so please set a new one.`; }
    const what = net === "story" ? "goes live on wocult.com" : net === "linkedin" ? "goes out on LinkedIn" : "is to be posted on Instagram by hand, and both of you get a reminder";
    await tell(`${had ? "New time" : "Scheduled"}, ${words(net)}: ${title}`, id, title, `<p>${PEOPLE[who].name} has set a time. It ${what} <b>${sayWhen(t.at)}</b>.</p>${moved ? `<p>${moved}</p>` : ""}<p>You do not need to do anything. To change or cancel it, open the story window.</p>`, others(who));
    return { ok: true, at: t.at, moved, title };
  }

  async function cancel(id, net, who) {
    const r = await of(id, net); if (!r || r.state !== "waiting") return false;
    const x = await end(r, "cancelled", `${PEOPLE[who].name} cancelled it`); if (!x.meta.changes) return false;
    let also = [];
    // Posts cannot go out before their story.
    if (net === "story") { const { results } = await q("SELECT * FROM schedule WHERE story_id = ? AND net != 'story' AND state = 'waiting'", id).all(); for (const y of results) await end(y, "cancelled", "The story's time was cancelled"); also = results.map((y) => words(y.net)); }
    const s = await d.story(id); await d.log(id, who, "unscheduled", words(net));
    await tell(`Schedule cancelled, ${words(net)}: ${s.title}`, id, s.title, `<p>${PEOPLE[who].name} has cancelled the time for ${THING[net]}${also.length ? `, and with it ${also.join(" and ")}` : ""}. Nothing goes out until one of you sets a new time or does it by hand.</p>`, others(who));
    return true;
  }

  // Why a plan can no longer run: a reason to stop, null when it was already done by hand, "wait" for a passing state, or "" when all is well.
  async function check(r) {
    const s = { status: r.s_status, version: r.s_version, hash: r.hash };
    if (r.net === "story") {
      if (s.status === "published") return null;
      if (["publishing", "changing_picture"].includes(s.status)) return "wait";
      if (s.status === "passed") return "The story was dropped.";
      if (r.held) return "The story was put on hold.";
      if (s.status === "changes_requested") return "Changes were asked for after the time was set.";
      if (s.status !== "with_editors" || s.version !== r.version || !(await same(r.sig, await sign(r, [s.hash])))) return "The draft or its picture changed after the time was set.";
      return "";
    }
    const row = { status: r[`${r.net}_status`], version: r[`${r.net}_version`] };
    if (["posting", "posted", "post_unsure"].includes(row.status)) return null;
    if (s.status === "passed") return "The story was dropped.";
    if (row.status !== (r.net === "reel" ? "video_ready" : "with_editors") || row.version !== r.version || !(await same(r.sig, await sign(r, post(JSON.parse(r[`${r.net}_posts`] || "[]")[r.n]))))) return "The post changed after the time was set.";
    if (s.status !== "published" && !r.story_waits) return "The story is not live and no longer has a time of its own.";
    return "";
  }

  // Runs each minute and does at most one thing. True means it did something, so the rest of that minute is left alone.
  async function run() {
    const { results } = await q(`SELECT c.*, s.title, s.status AS s_status, s.version AS s_version, s.hash, (SELECT 1 FROM meta WHERE key = 'hold:' || c.story_id) AS held, (SELECT 1 FROM schedule y WHERE y.story_id = c.story_id AND y.net = 'story' AND y.state IN ('waiting','going')) AS story_waits,
      l.status AS linkedin_status, l.version AS linkedin_version, CASE WHEN c.net = 'linkedin' THEN l.posts END AS linkedin_posts, i.status AS instagram_status, i.version AS instagram_version, CASE WHEN c.net = 'instagram' THEN i.posts END AS instagram_posts, v.status AS reel_status, v.version AS reel_version, CASE WHEN c.net = 'reel' THEN v.posts END AS reel_posts
      FROM schedule c JOIN stories s ON s.id = c.story_id LEFT JOIN social l ON l.story_id = c.story_id AND c.net = 'linkedin' LEFT JOIN instagram i ON i.story_id = c.story_id AND c.net = 'instagram' LEFT JOIN reels v ON v.story_id = c.story_id AND c.net = 'reel' WHERE c.state IN ('waiting','going') ORDER BY c.at, c.net = 'story' DESC LIMIT 60`).all();
    const stop = async (r, why) => { if (!(await end(r, "stopped", why)).meta.changes) return true; await d.log(r.story_id, "claude", "schedule_stopped", `${words(r.net)}: ${why}`); await tell(`Not going out as planned, ${words(r.net)}: ${r.title}`, r.story_id, r.title, `<p>${words(r.net) === "Story" ? "This story" : THING[r.net].replace(/^t/, "T")} was set for <b>${sayWhen(r.at)}</b>. The desk stopped it.</p><p><b>Why:</b> ${escapeHtml(why)}</p><p>When it is ready, set a new time or do it by hand.</p>`); return true; };
    const due = [];
    for (const r of results) {
      if (r.state === "going") { if (Date.parse(r.changed_at) < Date.now() - 10 * MIN) return stop(r, "The desk was cut off while it was going out. Check whether it went out before doing anything else."); continue; }
      const why = await check(r);
      if (why === "wait") continue;
      if (why === null) { await end(r, "done", "Done by hand before its time"); continue; }
      if (why) return stop(r, why);
      if (Date.parse(r.at) <= Date.now()) due.push(r);
    }
    for (const r of due) {
      if (Date.now() - Date.parse(r.at) > LATE) return stop(r, "The desk could not do it within three hours of its time.");
      if (r.net !== "story" && r.s_status !== "published") continue;
      if (!(await q("UPDATE schedule SET state = 'going', changed_at = ? WHERE story_id = ? AND net = ? AND at = ? AND state = 'waiting'", now(), r.story_id, r.net, r.at).run()).meta.changes) continue;
      if (["instagram", "reel"].includes(r.net)) {
        const path = NETWORKS[r.net].post, reel = r.net === "reel"; if (!reel) await d.dated(r.story_id, r.net, r.n).catch(() => {});
        const sent = await d.mail(`Post on Instagram now: ${r.title}`, async (w) => `<h1>It is time to post on Instagram</h1><p>${escapeHtml(r.title)}</p><p>${PEOPLE[r.who].name} set this reminder. <b>Open it on your phone</b>, because music can be added only in the Instagram app. Save the ${reel ? "video" : "pictures"} and caption there, post, then tap I have posted it.</p><p style="margin:18px 0 0"><a href="${BASE}/desk/${path}/${r.story_id}/${r.version}/${r.n}/${w}/${await d.sign(path, r.story_id, r.version, r.n, w)}" style="display:inline-block;padding:12px 18px;background:#FFC500;color:#2E2E30;font-weight:700;text-decoration:none">Open the ${reel ? "reel" : "post"}</a></p>`).catch(() => ({}));
        if (!Object.values(sent).includes("sent")) { await q("UPDATE schedule SET state = 'waiting', changed_at = ? WHERE story_id = ? AND net = ? AND state = 'going'", now(), r.story_id, r.net).run(); return true; }
        await end(r, "done", "Both editors were reminded"); await d.log(r.story_id, "claude", "reminded", words(r.net)); return true;
      }
      const x = r.net === "story" ? await d.publish(r.story_id, r.version, r.who, AGREED, true, JSON.parse(r.picks)) : await d.postSocial(r.story_id, r.version, r.n, r.who, AGREED, r.net);
      if (x.ok) { await end(r, "done", r.net === "story" ? "It went live" : "It went out"); return true; }
      return stop(r, x.reason);
    }
    return false;
  }

  // For the Schedule page and the editorial calendar.
  // Every row carries its story's whole state, so the page can show one card for each story (Anshul, 30 December 2026).
  const STATE = `s.status = 'published' AS is_live, l.status AS linkedin, i.status AS instagram, v.status AS reel, (SELECT group_concat(substr(key, 6)) FROM meta WHERE key IN ('skip:linkedin:' || s.id, 'skip:instagram:' || s.id)) AS off`, SOCIAL = "LEFT JOIN social l ON l.story_id = s.id LEFT JOIN instagram i ON i.story_id = s.id LEFT JOIN reels v ON v.story_id = s.id";
  const state = (r) => ({ version: r.version, live: r.is_live ? r.live_url : "", linkedin: r.linkedin || "", instagram: r.instagram || "", ...(r.reel && { reel: r.reel }), ...(r.off && { off: r.off.split(",").map((k) => k.split(":")[0]) }) });
  async function board(who) {
    const { results: plans } = await q(`SELECT c.story_id AS id, c.net, c.at, c.n, c.who, c.state, c.said, c.url, c.changed_at, s.title, s.section, s.live_url, s.version, ${STATE} FROM schedule c JOIN stories s ON s.id = c.story_id ${SOCIAL} WHERE c.state IN ('waiting','going') OR c.changed_at > ? ORDER BY c.at LIMIT 300`, new Date(Date.now() - 120 * 86400000).toISOString()).all();
    const { results: open } = await q(`SELECT x.id, x.net, x.title, x.section, x.at, s.live_url, s.version, ${STATE} FROM (
      SELECT s.id, 'story' AS net, s.title, s.section, s.updated_at AS at, s.version, 1 AS live FROM stories s WHERE s.status = 'with_editors' AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'hold:' || s.id)
      UNION ALL SELECT s.id, 'linkedin', s.title, s.section, l.updated_at, l.version, s.status = 'published' FROM social l JOIN stories s ON s.id = l.story_id WHERE l.status = 'with_editors' AND s.status IN ('published','with_editors') AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'skip:linkedin:' || s.id)
      UNION ALL SELECT s.id, 'instagram', s.title, s.section, i.updated_at, i.version, s.status = 'published' FROM instagram i JOIN stories s ON s.id = i.story_id WHERE i.status = 'with_editors' AND s.status IN ('published','with_editors') AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'skip:instagram:' || s.id)
      UNION ALL SELECT s.id, 'reel', s.title, s.section, v.updated_at, v.version, s.status = 'published' FROM reels v JOIN stories s ON s.id = v.story_id WHERE v.status = 'video_ready' AND s.status IN ('published','with_editors') AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'skip:instagram:' || s.id)
      ) x JOIN stories s ON s.id = x.id ${SOCIAL} WHERE NOT EXISTS (SELECT 1 FROM schedule c WHERE c.story_id = x.id AND c.net = x.net AND c.state IN ('waiting','going')) ORDER BY x.at DESC LIMIT 80`).all();
    const link = async (id) => (who ? { open: `${BASE + await windowLink(d, id, who)}#schedule` } : {});
    const plan = async (r) => ({ id: r.id, net: r.net, title: r.title, section: r.section, at: r.at, by: PEOPLE[r.who]?.name || "", state: r.state, said: r.said, angle: r.net === "linkedin" ? r.n + 1 : null, ...state(r), ended: r.changed_at, ...(await link(r.id)) });
    const all = []; for (const r of plans) all.push(await plan(r));
    const ready = []; for (const r of open) ready.push({ id: r.id, net: r.net, title: r.title, section: r.section, at: r.at, ...state(r), ...(await link(r.id)) });
    return { waiting: all.filter((r) => ["waiting", "going"].includes(r.state)), past: all.filter((r) => !["waiting", "going"].includes(r.state)).sort((a, b) => (a.ended < b.ended ? 1 : -1)), ready, own: await ownForCalendar(q, PEOPLE) };
  }
  return { of, near, make, cancel, run, board };
}
