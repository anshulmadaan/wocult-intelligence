// The Upper Hand, Wocult's weekly letter: the desk where an edition is built (Anshul, 29 December 2026).
// Stories come from wocult.com by themselves. An editor picks them, adds notes, and sees the letter as it will look.
// The parts and their order are those of the design he agreed on 27 December 2026. Nothing here can send the letter to readers yet: only a test to the editors.
import { escapeHtml as esc, need, stripHtml } from "./lib.js";
import { WALL, addJob, answerJob, clean, jobsOf, now, parse, web } from "./jobs.js";

export const UPPER_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS uh_stories (path TEXT PRIMARY KEY, section TEXT NOT NULL, title TEXT NOT NULL, line TEXT, act TEXT, image TEXT, alt TEXT, extra TEXT, published TEXT NOT NULL, seen TEXT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS uh_editions (no INTEGER PRIMARY KEY, goes_on TEXT NOT NULL, status TEXT NOT NULL, subject TEXT, preview TEXT, subjects TEXT, updated_at TEXT NOT NULL, updated_by TEXT)",
  "CREATE TABLE IF NOT EXISTS uh_items (id INTEGER PRIMARY KEY AUTOINCREMENT, edition INTEGER NOT NULL, slot TEXT NOT NULL, pos REAL NOT NULL, path TEXT, label TEXT, title TEXT NOT NULL, text TEXT, act TEXT, link TEXT, image TEXT, alt TEXT, credit TEXT, until TEXT, source TEXT, added_by TEXT, checked INTEGER DEFAULT 1, gone INTEGER DEFAULT 0, updated_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS uh_items_edition ON uh_items (edition, gone, slot, pos)"
];
// The parts of the letter. "fill" says which sections suit a part; "label" is what the small box beside the headline holds.
export const SLOTS = [
  { id: "cover", name: "Somewhere in India", hint: "One place, one picture and two or three lines about it.", most: 1, need: 1, picture: true },
  { id: "lead", name: "The story to understand", hint: "The one story every reader should know this week.", most: 1, need: 1, picture: true, half: "work" },
  { id: "missed", name: "What else did I miss?", hint: "Two or three stories, in a few lines each.", most: 4, need: 2, half: "work" },
  { id: "changed", name: "What did the government change?", hint: "Rules that touch pay, money, tax or travel. Start each with its number.", most: 5, need: 0, label: "The number, such as Rs 500", half: "work" },
  { id: "dates", name: "Dates to watch", hint: "Three dates that matter for a job, tax or a home loan.", most: 4, need: 2, label: "The date, such as 1 February", half: "work" },
  { id: "radio", name: "Wocult Radio", hint: "Three conversations for the ride home.", most: 3, need: 1, half: "life" },
  { id: "out", name: "Worth leaving the house for", hint: "Concerts, festivals, exhibitions and holidays.", most: 8, need: 2, label: "When, such as 14 to 18 January", half: "life", picture: true },
  { id: "discover", name: "Worth discovering", hint: "A place, a table and a book.", most: 4, need: 1, half: "life", picture: true },
  { id: "wear", name: "What to wear to work", hint: "Ideas for women and men. Leave it out in a week without a good one.", most: 3, need: 0, half: "life", picture: true },
  { id: "home", name: "How is everyone at home?", hint: "Health and family: parents, you, children.", most: 3, need: 1, label: "A number, if there is one", half: "life", picture: true },
  { id: "panel", name: "From Wocult", hint: "One invitation to the rest of Wocult, and only one: The Shift, a Wocult exclusive, a survey, or sharing the newsletter.", most: 1, need: 0, half: "life" },
  { id: "question", name: "Is it just me?", hint: "The question goes in the headline. Put each answer on its own line.", most: 1, need: 1, lines: true, half: "life" }
];
const SLOT = Object.fromEntries(SLOTS.map((s) => [s.id, s]));
// Where a story goes when an editor just presses Add.
const HOME = { Radio: "radio", Unwind: "discover", "Legally Yours": "changed" };
const CATEGORY = { d1bd863cfa5657aa9fe06a82a5162158: "Unwind", "89df573d35d6d5498fdf1bd7bf22f2e9": "Affairs", "9773556cd9745d6906458a1f84a510b6": "Work Culture", "0d540e030858e9d44dcc1682952fc6ca": "Voices", fc14fb5bf91d2cbea04e1478ce5dce47: "Voices", "44eecd884053201eb30ce580ede40003": "Signals", ba16508a03075b028487814ffc169e5e: "Worklife Playbook", bb228516138d925fb1c831c3cd16c6d2: "Legally Yours" };
const SITE = "https://www.wocult.com", CDN = "https://cdn.prod.website-files.com/6953cd76905788ee99a03a6c/", RADIO = "6b0411934634a08230058ff4", SITE_ID = "6953cd76905788ee99a03a6c";
const istDay = (t = Date.now()) => new Date(t + 330 * 60000).toISOString().slice(0, 10);
const nextFriday = (from) => { const d = new Date(`${from}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + (((5 - d.getUTCDay() + 7) % 7) || 7)); return d.toISOString().slice(0, 10); };
export const longDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(",", "");
const cut = (v, max) => { const t = clean(stripHtml(String(v || "")), 2000); if (t.length <= max) return t; const s = t.slice(0, max), end = Math.max(s.lastIndexOf(". "), s.lastIndexOf("? ")); return end > max * 0.4 ? s.slice(0, end + 1) : `${s.slice(0, s.lastIndexOf(" "))}...`; };

// Reads what is live on wocult.com, one small page of one collection each minute, so that a Worker on the free plan can manage it.
const LISTS = [["posts", (e) => e.WEBFLOW_POSTS_COLLECTION_ID], ["radio-content", () => RADIO], ["news", (e) => e.WEBFLOW_NEWS_COLLECTION_ID]], PAGE = 20;
const rowOf = (list, i) => {
  const f = i.fieldData || {}, at = f["published-date"] || f["publish-date"] || i.lastPublished || i.createdOn, base = { path: `/${list}/${f.slug}`, title: clean(f.name, 200), published: new Date(at).toISOString() };
  if (list === "news") return { ...base, section: "News brief", line: cut(f.standfirst || f["seo-description"], 260), image: f["news-image"]?.url, alt: f["news-image"]?.alt, extra: { credit: clean(f["image-attribution"], 160) } };
  if (list === "posts") return { ...base, section: CATEGORY[f.category] || "Other", line: cut(f["sub-title-heading"] || f["40-word-intro"] || f.excerpt || f["story-intro"], 260), act: clean(f.takeaway, 200), image: f["post-image"]?.url, alt: f["post-image"]?.alt, extra: {} };
  return { ...base, section: "Radio", line: [f["guest-name"], f.duration && String(f.duration).replace(/\bmin\b/, "minutes")].filter(Boolean).map((x) => clean(x, 80)).join(", "), image: f["cover-image"]?.url, alt: f["cover-image"]?.alt || clean(f["guest-name"], 80), extra: {} };
};
export async function syncStories(env, d) {
  const s = parse(await d.meta("uh_sync")) || { list: 0, offset: 0, whole: null }, at = Date.now(); if (s.rest && at < s.rest) return;
  // Once a day it goes through everything, and lets go of what is no longer live. In between it looks at the newest page of each.
  const whole = s.whole || (!s.full || at - Date.parse(s.full) > 86400000 ? now() : null), [list, id] = LISTS[s.list];
  const r = await fetch(`https://api.webflow.com/v2/collections/${id(env)}/items/live?limit=${PAGE}&offset=${s.offset}&sortBy=lastPublished&sortOrder=desc`, { headers: { Authorization: `Bearer ${String(env.WEBFLOW_TOKEN).trim()}` } });
  if (!r.ok) { await d.setMeta("uh_sync_error", `${now()} ${r.status}`); return d.setMeta("uh_sync", JSON.stringify({ ...s, rest: at + 600000 })); }
  const items = ((await r.json()).items || []).filter((i) => i.fieldData?.slug && i.fieldData.name), t = now();
  if (items.length) await d.db.batch(items.map((i) => { const x = rowOf(list, i); return d.q("INSERT INTO uh_stories (path, section, title, line, act, image, alt, extra, published, seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT(path) DO UPDATE SET section = ?2, title = ?3, line = ?4, act = ?5, image = ?6, alt = ?7, extra = ?8, published = ?9, seen = ?10", x.path, x.section, x.title, x.line || "", x.act || "", web(x.image), clean(x.alt, 200), JSON.stringify(x.extra), x.published, t); }));
  const more = whole && items.length === PAGE, last = !more && s.list === LISTS.length - 1, next = { list: more ? s.list : last ? 0 : s.list + 1, offset: more ? s.offset + PAGE : 0, whole: last ? null : whole, full: s.full, read: t, rest: last ? at + 480000 : 0 };
  if (last && whole) { await d.q("DELETE FROM uh_stories WHERE seen < ?", whole).run(); next.full = now(); }
  await d.setMeta("uh_sync", JSON.stringify(next));
}
// How many people have signed up on the website. Only counts are kept here: addresses stay in Webflow.
export async function readSignups(env, d) {
  if ((await d.meta("uh_signups_day")) === istDay()) return; await d.setMeta("uh_signups_day", istDay());
  const seen = new Map();
  for (let offset = 0; offset < 1000; offset += 100) {
    const r = await fetch(`https://api.webflow.com/v2/sites/${SITE_ID}/form_submissions?limit=100&offset=${offset}`, { headers: { Authorization: `Bearer ${String(env.WEBFLOW_TOKEN).trim()}` } });
    if (!r.ok) return d.setMeta("uh_signups_error", `${now()} ${r.status}`);
    const list = (await r.json()).formSubmissions || [];
    for (const x of list) { const mail = String(x.formResponse?.["email-address"] || "").trim().toLowerCase(); if (mail && (!seen.has(mail) || x.dateSubmitted < seen.get(mail))) seen.set(mail, x.dateSubmitted); }
    if (list.length < 100) break;
  }
  const days = {}; for (const at of seen.values()) { const k = istDay(Date.parse(at)); days[k] = (days[k] || 0) + 1; }
  await d.setMeta("uh_signups", JSON.stringify({ at: now(), total: seen.size, days })); await d.q("DELETE FROM meta WHERE key = 'uh_signups_error'").run();
}

const itemsOf = async (d, no) => (await d.q("SELECT * FROM uh_items WHERE edition = ? AND gone = 0 ORDER BY pos, id", no).all()).results;
async function current(d) {
  const e = await d.q("SELECT * FROM uh_editions WHERE status != 'sent' ORDER BY no LIMIT 1").first(); if (e) return e;
  const last = await d.q("SELECT max(no) AS no, max(goes_on) AS day FROM uh_editions").first(), today = istDay(), from = last.day && last.day > today ? last.day : today;
  await d.q("INSERT INTO uh_editions (no, goes_on, status, updated_at) VALUES (?, ?, 'building', ?) ON CONFLICT DO NOTHING", (last.no || 0) + 1, nextFriday(from), now()).run();
  return d.q("SELECT * FROM uh_editions WHERE no = ?", (last.no || 0) + 1).first();
}

// What stands between this edition and Friday. "must" stops it being marked ready; "look" is worth a glance.
export function checksOf(e, items, html, live) {
  const out = [], add = (level, text, slot) => out.push({ level, text, ...(slot && { slot }) }), of = (id) => items.filter((i) => i.slot === id);
  if (!clean(e.subject, 200)) add("must", "Write the subject line"); else if (e.subject.length > 50) add("look", `The subject line has ${e.subject.length} characters. Phones show about 40`);
  if (!clean(e.preview, 200)) add("look", "Add the line shown beside the subject in the inbox");
  for (const s of SLOTS) { const n = of(s.id).length; if (n < s.need) add("must", n ? `${s.name}: add ${s.need - n} more` : `${s.name} is empty`, s.id); }
  const q = of("question")[0], answers = String(q?.text || "").split("\n").filter((x) => x.trim()).length; if (q && (answers < 2 || answers > 4)) add("must", "Is it just me? needs two to four answers, one on each line", "question");
  const unread = items.filter((i) => !i.checked); if (unread.length) add("must", `Read and approve ${unread.length === 1 ? "one part" : `${unread.length} parts`} the desk wrote`, unread[0].slot);
  for (const i of items) {
    if (i.until && i.until < e.goes_on) add("must", `"${i.title}" will be over by the time this goes out`, i.slot);
    if (i.path && live && !live.has(i.path)) add("must", `"${i.title}" is no longer on wocult.com`, i.slot);
    if (i.image && SLOT[i.slot]?.picture && !i.credit) add("look", `Say who took the picture for "${i.title}"`, i.slot);
  }
  if (of("lead").length && !of("lead")[0].act) add("look", "The story to understand has no yellow line: what should the reader do?", "lead");
  const kb = Math.round(new TextEncoder().encode(html).length / 1024); if (kb > 95) add("must", `The newsletter is ${kb} KB. Gmail cuts it off at about 100, so take something out`);
  return out;
}

// The letter as an email: tables and plain styles, because Outlook ignores most of what a web page can do.
const F = "font-family:Merriweather,Georgia,serif;", I = "#111111", W = "#FFFFFF";
const LOOK = { lead: [W, I], missed: ["#F6F3ED", I], changed: ["#00563B", W], dates: [W, I], radio: ["#F6F3EC", I], out: ["#000000", W], discover: [W, I], wear: ["#E8E4DC", I], home: ["#5E1224", W], panel: ["#F6F3ED", I], question: [W, I] };
const SUB = { lead: "", missed: "", changed: "Rules that touch your money and your time", dates: "For your job, your tax and your home loan", radio: "Conversations and music for the ride home. On air day and night, and free.", out: "Concerts, festivals and days with family", discover: "A place, a table and a book", wear: "Ideas for women and men", home: "Your parents, you and your child", panel: "", question: "One question every Friday, to learn how India really works" };
export function letterHtml(e, items) {
  const of = (id) => items.filter((i) => i.slot === id), pic = (i, h) => (i?.image ? `<img src="${esc(i.image)}" alt="${esc(i.alt || "")}" width="680"${h ? ` height="${h}"` : ""} style="display:block;width:100%;${h ? `max-height:${h}px;object-fit:cover;` : "height:auto;"}border:0">` : "");
  const p = (t, c, size = 17, more = "") => `<p style="margin:0;${F}font-size:${size}px;line-height:155%;color:${c};${more}">${t}</p>`, text = (t) => esc(t).replace(/\n/g, "<br>"), href = (i) => i.link || (i.path ? SITE + i.path : "");
  const act = (t, c) => (t ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:14px"><tr><td width="13" valign="top" style="padding-top:7px"><div style="width:13px;height:13px;background:#FFC500;font-size:1px;line-height:13px">&nbsp;</div></td><td style="padding-left:11px">${p(esc(t), c, 17, "font-weight:700;")}</td></tr></table>` : "");
  const credit = (i, c) => (i?.image && i.credit ? p(esc(i.credit), c, 13, "font-style:italic;padding-top:8px;") : ""), read = (i, c) => (href(i) ? p(`<a href="${esc(href(i))}" style="color:${c};font-weight:700">${href(i).startsWith(SITE) ? "Read it on Wocult" : "See the details"}</a>`, c, 16, "padding-top:12px;") : "");
  const part = (id, inner, top = "") => { const [bg, c] = LOOK[id]; return `<tr><td id="part-${id}" bgcolor="${bg}" style="background:${bg};color:${c}">${top}<div class="in" style="padding:52px 40px"><h2 style="margin:0;${F}font-size:54px;line-height:106%;font-weight:400;letter-spacing:-2.4px;color:${c}">${SLOT[id].name}</h2>${SUB[id] ? p(SUB[id], c, 18, "padding-top:14px;") : ""}${inner}</div></td></tr>`; };
  const small = (i) => i.slot === "out" || i.label.length > 12, one = (i, c, size, first) => `<div style="padding-top:${first ? 28 : 34}px">${i.label ? `<div style="${F}font-size:${small(i) ? 20 : 52}px;line-height:115%;font-weight:${small(i) ? 700 : 400};letter-spacing:-.6px;color:${c};padding-bottom:6px">${esc(i.label)}</div>` : ""}<h3 style="margin:0;${F}font-size:${size}px;line-height:120%;font-weight:900;letter-spacing:-.5px;color:${c}">${esc(i.title)}</h3>${i.text ? p(text(i.text), c, 17, "padding-top:10px;") : ""}${act(i.act, c)}${read(i, c)}</div>`;
  const list = (id, size = 25) => { const l = of(id), c = LOOK[id][1]; return l.length ? part(id, l.map((i, n) => `${n === 0 || !i.image || !SLOT[id].picture ? "" : `<div style="padding-top:30px">${pic(i)}${credit(i, c)}</div>`}${one(i, c, n === 0 ? size + 4 : size, n === 0)}`).join(""), SLOT[id].picture && l[0].image ? `${pic(l[0])}${l[0].credit ? `<div class="cr" style="padding:0 40px">${credit(l[0], c)}</div>` : ""}` : "") : ""; };
  const cover = of("cover")[0], q = of("question")[0], radio = of("radio"), life = SLOTS.some((s) => s.half === "life" && of(s.id).length);
  const row = (l) => `<div style="border-top:1px solid ${I};margin-top:22px;padding-top:14px">${p(`<a href="${esc(href(l))}" style="color:${I};font-weight:700;text-decoration:none">${esc(l.title)}</a>`, I, 19)}${l.text ? p(text(l.text), I, 15, "padding-top:4px;") : ""}</div>`;
  const missed = of("missed"), M = LOOK.missed[1];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(e.subject || "The Upper Hand")}</title><style>@import url('https://fonts.googleapis.com/css2?family=Merriweather:ital,wght@0,400;0,700;0,900;1,400&display=swap');@media(max-width:600px){.in{padding:36px 22px!important}.cr{padding:0 22px!important}.t{font-size:62px!important}h2{font-size:40px!important}}</style></head><body style="margin:0;padding:0;background:#D9D6CF"><div style="display:none;max-height:0;overflow:hidden">${esc(e.preview || "")}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td align="center"><table role="presentation" width="680" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:680px;table-layout:fixed;background:${W}">
<tr><td bgcolor="#000000" style="background:#000000"><div class="in" style="padding:30px 40px 40px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td><img src="${CDN}6b308bfc02b894d5f74bc5c4_upper-hand-1-wocult-white.png" alt="WOCULT" width="190" style="display:block;width:190px;height:auto;border:0;color:${W};${F}font-size:30px;font-weight:900"></td><td align="right">${p(esc(longDay(e.goes_on)), W, 14)}</td></tr></table><h1 class="t" style="margin:38px 0 0;${F}font-size:98px;line-height:98%;font-weight:900;letter-spacing:-5px;color:${W}">The Upper<br>Hand</h1>${p("Stay ahead at work. Get more out of life.<br>Every Friday. 6 PM.", W, 20, "padding-top:20px;")}</div>${cover ? pic(cover) : ""}</td></tr>
${cover ? `<tr><td><div class="in" style="padding:26px 40px 30px">${p(`<b>Somewhere in India: ${esc(cover.title)}</b>`, I, 19)}${cover.text ? p(text(cover.text), I, 16, "padding-top:6px;") : ""}${credit(cover, "#5A564E")}</div></td></tr>` : ""}
<tr><td><div class="in" style="padding:0 40px 14px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${[["90 seconds", "Read only the yellow squares. Each is one thing to do."], ["3 minutes", "Read down to \u2018Laptop shut\u2019. That is your week at work."], ["6 minutes", "Read it all, with a cup of tea."]].map(([a, b]) => `<td width="33%" valign="top" style="border-top:3px solid ${I};padding:12px 12px 12px 0">${p(`<b>${a}</b>`, I, 17)}${p(b, I, 14, "padding-top:4px;")}</td>`).join("")}</tr></table></div></td></tr>
${of("lead")[0] ? part("lead", `${of("lead")[0].image ? `<div style="padding-top:26px">${pic(of("lead")[0])}${credit(of("lead")[0], "#5A564E")}</div>` : ""}${one(of("lead")[0], I, 36, true)}`) : ""}
${missed.length ? part("missed", missed.map((i, n) => `${n === 0 && i.image ? `<div style="padding-top:26px">${pic(i)}${credit(i, "#5A564E")}</div>` : ""}${one(i, M, n ? 25 : 32, n === 0)}`).join("")) : ""}
${list("changed")}${list("dates")}
${life ? `<tr><td bgcolor="#D2BAA5" style="background:#D2BAA5"><div class="in" style="padding:46px 40px"><h2 style="margin:0;${F}font-size:72px;line-height:100%;font-weight:900;letter-spacing:-4px;color:${I}">Good.<br>Laptop shut.</h2>${p("That was your week at work. Everything from here is for your weekend.", I, 18, "padding-top:16px;")}</div></td></tr>` : ""}
${radio.length ? part("radio", `<p style="margin:24px 0 0"><a href="${SITE}/radio" style="display:inline-block;background:#FFC500;color:${I};text-decoration:none;${F}font-size:18px;font-weight:700;padding:15px 28px">Listen now</a></p>${radio.map(row).join("")}`) : ""}
${list("out")}${list("discover", 28)}${list("wear", 22)}${list("home")}${list("panel", 28)}
${q ? part("question", `${p(esc(q.title), I, 24, "font-weight:700;padding:26px 0 18px;")}${String(q.text || "").split("\n").filter((x) => x.trim()).slice(0, 4).map((x) => `<div style="border-top:1px solid ${I};padding:15px 0">${p(esc(x.trim()), I, 24)}</div>`).join("")}`) : ""}
<tr><td bgcolor="#000000" style="background:#000000"><div class="in" style="padding:52px 40px 40px"><h2 style="margin:0;${F}font-size:54px;line-height:106%;font-weight:400;letter-spacing:-2.4px;color:${W}">Ask us anything</h2>${p("What did you wonder about this week, at work, at home or about money? Write to us. We find out and answer in a coming issue, with your name or without it.", W, 18, "padding-top:16px;")}<p style="margin:22px 0 0"><a href="mailto:hello@wocult.com?subject=A%20question%20for%20The%20Upper%20Hand" style="display:inline-block;background:#FFC500;color:${I};text-decoration:none;${F}font-size:17px;font-weight:700;padding:15px 28px">Ask a question</a></p>${p(`Know someone who would enjoy this?<br><a href="mailto:?subject=You%20might%20enjoy%20The%20Upper%20Hand&amp;body=A%20weekly%20newsletter%20from%20Wocult%2C%20every%20Friday%20at%206%20pm%3A%20https%3A%2F%2Fwww.wocult.com%2F" style="color:${W};font-weight:700">Send them The Upper Hand</a>`, W, 18, "padding-top:32px;")}${p("See you next Friday.<br>The Wocult team", W, 17, "padding-top:32px;")}${p(`Work, culture and life for professionals in India. Read us any day at <a href="${SITE}/" style="color:${W}">wocult.com</a>.`, W, 16, "padding-top:24px;")}${p("You signed up for The Upper Hand at wocult.com. Stories on law, money and health are general information, not advice for your case.", "#BDB8AE", 13, "padding-top:22px;")}</div></td></tr>
</table></td></tr></table></body></html>`;
}

export const editionDue = async (d, today) => { const e = await d.q("SELECT no, goes_on, status FROM uh_editions WHERE status != 'sent' ORDER BY no LIMIT 1").first(); if (!e || e.goes_on > new Date(Date.parse(today) + 3 * 86400000).toISOString().slice(0, 10)) return null; const items = await itemsOf(d, e.no), full = await d.q("SELECT * FROM uh_editions WHERE no = ?", e.no).first(), left = checksOf(full, items, letterHtml(full, items)).filter((c) => c.level === "must").length; return { ...e, left }; };

export async function upperData(d, who, pool = true) {
  const e = await current(d), items = await itemsOf(d, e.no), html = letterHtml(e, items), words = items.reduce((n, i) => n + [i.title, i.text, i.act].join(" ").split(/\s+/).filter(Boolean).length, 0);
  const { results: rows } = await d.q("SELECT path, section, title, line, image, published FROM uh_stories ORDER BY published DESC LIMIT 1500").all();
  const m = Object.fromEntries((await d.q("SELECT key, value FROM meta WHERE key IN ('uh_signups','uh_signups_error','uh_sync','numbers:visits')").all()).results.map((r) => [r.key, r.key === "uh_signups_error" ? r.value : parse(r.value)]));
  // Until everything on the website has been read once, a story that is missing here may simply not have arrived yet.
  const live = m.uh_sync?.full ? new Set((await d.q("SELECT s.path FROM uh_items i JOIN uh_stories s ON s.path = i.path WHERE i.edition = ? AND i.gone = 0", e.no).all()).results.map((x) => x.path)) : null;
  const views = Object.fromEntries((m["numbers:visits"]?.data.pages || []).map((x) => [x.name, x.views])), { results: used } = await d.q("SELECT DISTINCT path, edition FROM uh_items WHERE gone = 0 AND path IS NOT NULL AND edition < ?", e.no).all();
  return {
    edition: { ...e, subjects: parse(e.subjects) || [], day: longDay(e.goes_on), minutes: Math.max(1, Math.round((words + 170) / 220)), words }, slots: SLOTS, items, html, checks: checksOf(e, items, html, live), jobs: who ? await jobsOf(d, ["edition"]) : [],
    past: (await d.q("SELECT no, goes_on, subject FROM uh_editions WHERE status = 'sent' ORDER BY no DESC LIMIT 52").all()).results, signups: m.uh_signups, signups_error: !!m.uh_signups_error, visitors: m["numbers:visits"]?.data.week.people ?? null, stories_read: m.uh_sync?.read || null,
    ...(pool && { stories: rows.map((r) => ({ ...r, views: views[r.path] || 0, used: used.find((u) => u.path === r.path)?.edition || null })) })
  };
}

const FIELD = { label: 60, title: 200, act: 240, alt: 200, credit: 160 };
export async function upperAction(env, d, who, form, address) {
  const e = await current(d), id = Number(form.get("id") || 0), what = String(form.get("do") || ""), slot = String(form.get("slot") || "");
  const touch = () => d.q("UPDATE uh_editions SET updated_at = ?, updated_by = ?, status = CASE WHEN status = 'ready' THEN 'building' ELSE status END WHERE no = ?", now(), who, e.no).run(), item = () => d.q("SELECT * FROM uh_items WHERE id = ? AND edition = ?", id, e.no).first();
  const count = async (s) => (await d.q("SELECT count(*) AS n FROM uh_items WHERE edition = ? AND slot = ? AND gone = 0", e.no, s).first()).n, room = async (s) => ((await count(s)) < SLOT[s].most ? "" : SLOT[s].most === 1 ? `${SLOT[s].name} already has one. Remove or move it first.` : `${SLOT[s].name} is full, with ${SLOT[s].most}.`);
  const add = (x) => d.q("INSERT INTO uh_items (edition, slot, pos, path, label, title, text, act, link, image, alt, credit, until, source, added_by, checked, updated_at) VALUES (?, ?, (SELECT coalesce(max(pos), 0) + 1 FROM uh_items WHERE edition = ? AND slot = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", e.no, x.slot, e.no, x.slot, x.path || null, x.label || "", x.title, x.text || "", x.act || "", x.link || "", x.image || "", x.alt || "", x.credit || "", x.until || null, x.source || "", x.added_by || who, x.checked ?? 1, now()).run();
  const story = async (path, s) => { const x = await d.q("SELECT * FROM uh_stories WHERE path = ?", path).first(); if (!x) return "That story is not on wocult.com any more."; await add({ slot: s, path: x.path, title: x.title, text: x.line, act: x.act, image: x.image, alt: x.alt, credit: parse(x.extra)?.credit }); return ""; };
  switch (what) {
    case "add": { const path = String(form.get("path") || ""), row = await d.q("SELECT section FROM uh_stories WHERE path = ?", path).first(); if (!row) return "That story is not on wocult.com any more.";
      if (await d.q("SELECT 1 FROM uh_items WHERE edition = ? AND path = ? AND gone = 0", e.no, path).first()) return "This story is already in the edition.";
      const s = SLOT[slot] ? slot : HOME[row.section] || (["News brief", "Affairs", "Signals"].includes(row.section) && !(await count("lead")) ? "lead" : "missed"), full = await room(s); if (full) return full; const bad = await story(path, s); if (!bad) await touch(); return bad; }
    case "note": case "edit": {
      const v = Object.fromEntries(Object.entries(FIELD).map(([k, max]) => [k, clean(form.get(k), max)])), body = String(form.get("text") || "").replace(/\r/g, "").replace(/[^\S\n]+/g, " ").trim().slice(0, 1200), link = clean(form.get("link"), 600), image = clean(form.get("image"), 600), until = String(form.get("until") || "");
      if (!v.title) return "Write the headline."; if (link && !web(link)) return "The link must start with https://"; if (image && !web(image)) return "The picture link must start with https://"; if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return "Choose the date from the calendar."; if (/\u2014/.test(Object.values(v).join("") + body)) return "Please take out the long dash.";
      if (what === "note") { if (!SLOT[slot]) return "That did not work."; const full = await room(slot); if (full) return full; await add({ ...v, slot, text: body, link, image, until }); }
      else { const r = await d.q("UPDATE uh_items SET label = ?, title = ?, act = ?, alt = ?, credit = ?, text = ?, link = ?, image = ?, until = ?, checked = 1, updated_at = ? WHERE id = ? AND edition = ?", v.label, v.title, v.act, v.alt, v.credit, body, link, image, until || null, now(), id, e.no).run(); if (!r.meta.changes) return "That part was not found."; }
      await touch(); return ""; }
    case "move": { const i = await item(); if (!i || !SLOT[slot] || i.slot === slot) return "Nothing was changed."; const full = await room(slot); if (full) return full; await d.q("UPDATE uh_items SET slot = ?, pos = (SELECT coalesce(max(pos), 0) + 1 FROM uh_items WHERE edition = ? AND slot = ?) WHERE id = ?", slot, e.no, slot, id).run(); await touch(); return ""; }
    case "up": case "down": { const i = await item(); if (!i) return "That part was not found."; const o = await d.q(`SELECT id, pos FROM uh_items WHERE edition = ? AND slot = ? AND gone = 0 AND id != ? AND pos ${what === "up" ? "<=" : ">="} ? ORDER BY pos ${what === "up" ? "DESC" : "ASC"} LIMIT 1`, e.no, i.slot, id, i.pos).first(); if (!o) return "Nothing was changed."; await d.db.batch([d.q("UPDATE uh_items SET pos = ? WHERE id = ?", o.pos, id), d.q("UPDATE uh_items SET pos = ? WHERE id = ?", i.pos, o.id)]); await touch(); return ""; }
    case "remove": { const r = await d.q("UPDATE uh_items SET gone = 1, updated_at = ? WHERE id = ? AND edition = ? AND gone = 0", now(), id, e.no).run(); if (!r.meta.changes) return "Nothing was changed."; await touch(); return ""; }
    case "restore": { const i = await item(); if (!i?.gone) return "Nothing was changed."; const full = await room(i.slot); if (full) return full; await d.q("UPDATE uh_items SET gone = 0 WHERE id = ?", id).run(); await touch(); return ""; }
    case "check": { const r = await d.q("UPDATE uh_items SET checked = 1 WHERE id = ? AND edition = ?", id, e.no).run(); return r.meta.changes ? "" : "Nothing was changed."; }
    case "subject": { const s = clean(form.get("subject"), 120), p = clean(form.get("preview"), 200); if (/\u2014/.test(s + p)) return "Please take out the long dash."; await d.q("UPDATE uh_editions SET subject = ?, preview = ? WHERE no = ?", s, p, e.no).run(); await touch(); return ""; }
    case "date": { const v = String(form.get("goes_on") || ""); if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < istDay()) return "Choose a date from today on."; await d.q("UPDATE uh_editions SET goes_on = ? WHERE no = ?", v, e.no).run(); await touch(); return ""; }
    case "fill": return fill(d, e, story, touch);
    case "ask": { if (slot && !SLOT[slot]) return "That did not work."; return addJob(d, who, "edition", `${e.no}:${slot || "all"}`, clean(form.get("note"), 400)); }
    case "answer": return answerJob(d, id, String(form.get("reply")));
    case "test": { const items = await itemsOf(d, e.no); if (!items.length) return "There is nothing in this edition yet."; const r = await env.DESK_MAIL.send({ to: address, subject: `Test: ${e.subject || `The Upper Hand, edition ${e.no}`}`, html: letterHtml(e, items) }); return r.ok ? "" : "The test email could not be sent. Try again in a minute."; }
    case "ready": { const items = await itemsOf(d, e.no), n = checksOf(e, items, letterHtml(e, items)).filter((c) => c.level === "must").length; if (n) return `${n === 1 ? "One thing is" : `${n} things are`} still to be done first.`; await d.q("UPDATE uh_editions SET status = 'ready', updated_at = ?, updated_by = ? WHERE no = ?", now(), who, e.no).run(); return ""; }
    case "sent": { if (e.status !== "ready") return "Mark it ready first."; await d.q("UPDATE uh_editions SET status = 'sent', updated_at = ?, updated_by = ? WHERE no = ?", now(), who, e.no).run(); return ""; }
    default: return "That did not work.";
  }
}
// A first go at the empty parts, from the week's own numbers: no writing, and nothing an editor chose is touched.
async function fill(d, e, story, touch) {
  const items = await itemsOf(d, e.no), has = (s) => items.filter((i) => i.slot === s).length, { results: used } = await d.q("SELECT path FROM uh_items WHERE path IS NOT NULL AND gone = 0").all(), taken = new Set(used.map((u) => u.path));
  const views = Object.fromEntries((parse(await d.meta("numbers:visits"))?.data.pages || []).map((x) => [x.name, x.views])), week = new Date(Date.now() - 7 * 86400000).toISOString(), { results: rows } = await d.q("SELECT path, section, published FROM uh_stories ORDER BY published DESC LIMIT 300").all();
  const best = (sections, days = true) => rows.filter((r) => sections.includes(r.section) && !taken.has(r.path) && (!days || r.published >= week)).sort((a, b) => (views[b.path] || 0) - (views[a.path] || 0) || (a.published < b.published ? 1 : -1)); let n = 0;
  const put = async (slot, list, most) => { for (const r of list.slice(0, Math.max(0, most - has(slot)))) { if (!(await story(r.path, slot))) { taken.add(r.path); n++; } } };
  await put("lead", best(["News brief", "Affairs", "Signals"]), 1); await put("missed", best(["News brief", "Signals", "Worklife Playbook", "Work Culture", "Affairs"]), 3); await put("radio", best(["Radio"], false), 3); await put("discover", best(["Unwind"]), 2);
  if (!n) return "Nothing to add: these parts are full, or there is no new story for them."; await touch(); return "";
}

export const UPPER_HOW = { edition: `${WALL} You are writing for The Upper Hand, Wocult's weekly newsletter for professionals in India, women as much as men, managers included. Its promise: Stay ahead at work. Get more out of life. Write only the parts in write_these, to their hints and up to the number of places left. Readers have very little time: plain English, short sentences, one idea in each item, 15 to 45 words of text. act is the yellow line: one thing to do now, under 14 words, or empty if there is nothing honest to say. Check every fact, date, price and place at its source with web search, and give that page as source. For anything with an end date, give until. No item may be over before the newsletter goes out. Health items say plainly when something is a link and not proof, and send the reader to a doctor and never to a diagnosis. For question, the headline is a small scene or question from working life that people will recognise, and text holds three answers on three lines. For cover, choose a place in India with one true and surprising detail, and leave the picture out. Never set readers against their bosses. Do not repeat what is already in the letter or in earlier ones. If all parts are asked for, also give four subject lines under 45 characters: three plain ones that say what the reader gets, and one witty, and a preview line under 110 characters. Then call desk_growth_save with edition.` };
export async function upperJob(d, j) {
  const [no, slot] = j.ref.split(":"), e = await d.q("SELECT * FROM uh_editions WHERE no = ?", Number(no)).first(), items = await itemsOf(d, Number(no)), { results: before } = await d.q("SELECT edition, slot, title FROM uh_items WHERE edition < ? AND gone = 0 ORDER BY edition DESC LIMIT 60", Number(no)).all();
  const parts = SLOTS.filter((s) => (slot === "all" ? items.filter((i) => i.slot === s.id).length < s.need || (s.need === 0 && s.id !== "panel" && !items.some((i) => i.slot === s.id)) : s.id === slot)).map((s) => ({ slot: s.id, name: s.name, hint: s.hint, label: s.label, places_left: s.most - items.filter((i) => i.slot === s.id).length })).filter((s) => s.places_left > 0);
  return { goes_out: longDay(e.goes_on), date: e.goes_on, write_these: parts, the_editor_said: j.note, in_the_letter: items.map((i) => ({ slot: i.slot, title: i.title, text: i.text })), in_earlier_letters: before, subject_now: e.subject, all_parts: slot === "all" };
}
export async function saveUpperJob(d, j, given) {
  const [no, slot] = j.ref.split(":"), e = await d.q("SELECT * FROM uh_editions WHERE no = ?", Number(no)).first(); need(e && e.status !== "sent", "This edition has already gone out.");
  need(given.items?.length || given.subjects?.length, "Give items, subject lines or both.");
  for (const i of given.items || []) { need(slot === "all" || i.slot === slot, `Only ${slot} was asked for.`); need(!i.until || i.until >= e.goes_on, `"${i.title}" will be over before the newsletter goes out.`); }
  const items = await itemsOf(d, e.no), left = Object.fromEntries(SLOTS.map((s) => [s.id, s.most - items.filter((i) => i.slot === s.id).length]));
  for (const i of given.items || []) if (left[i.slot]-- > 0) await d.q("INSERT INTO uh_items (edition, slot, pos, label, title, text, act, link, until, source, added_by, checked, updated_at) VALUES (?, ?, (SELECT coalesce(max(pos), 0) + 1 FROM uh_items WHERE edition = ? AND slot = ?), ?, ?, ?, ?, ?, ?, ?, 'claude', 0, ?)", e.no, i.slot, e.no, i.slot, i.label || "", i.title, i.text || "", i.act || "", i.link || "", i.until || null, i.source, now()).run();
  await d.q("UPDATE uh_editions SET subjects = coalesce(?, subjects), preview = CASE WHEN coalesce(preview,'') = '' THEN ? ELSE preview END, status = 'building', updated_at = ? WHERE no = ?", given.subjects?.length ? JSON.stringify(given.subjects) : null, given.preview || "", now(), e.no).run();
  return "used";
}
