// News on cards: a story's LinkedIn carousel, shown as cards on the Affairs page and on /news-on-cards.
// Anshul decides for each story, just before it is published (31 December 2026). Answers are kept by the story's
// address, so a story published straight in Webflow can be answered too, from the ideas email.
import { slideImages } from "./art.js";
import { escapeHtml, need } from "./lib.js";

const now = () => new Date().toISOString();
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const SITE = "https://www.wocult.com";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// The beats of news briefs, as the News collection names them (31 December 2026). A beat added later shows as "News".
const BEATS = { "26b338ed973fe5a8e9723ee27c3cab91": "Companies", "8a9188ad0192ce310bd9257582c1023b": "Hiring", "86e2769a55224948009e72cd807be288": "Layoffs", "d7848449825b79b04c003d8099ec052c": "Pay and benefits", "3d2bc6df72514200bc5881d484c75b2d": "Pay and benefits", "3710b9c1e048787e8cbd898a0a33e53f": "AI at work", "517b81d814d4420e12e5f16b1778758f": "Policy and economy", "c2d8a432de6795e2b54a38f6cf528470": "Leadership", "227d8b629942ea8e036037b07637ee05": "Entrepreneurship", "169e2cfd9c6726e4f3c9a9acdad2e19e": "Workplace Culture", "b64ca2853885e52d1fa5552e4bf2e274": "Diversity & Inclusion", "8bf0805fc2a0b74eae53e20f1c3450df": "Power & Politics", "3db495c7e94bf389598c836d62788aea": "Diaspora", "5cc8138d132a38d9b3f56a158cf63694": "Future of Work", "2b7633c191850cfbde9d1e42a8049b2d": "Women at work", "cfd18ecc34e4dad384dc65a6292bb06e": "Burnout and wellbeing" };
// How long a Yes waits for its LinkedIn carousel before the editors are told, once.
const WAIT_DAYS = 3;

// A story's address on wocult.com, such as /news/some-slug, or null.
export const cardsPath = (url) => { const m = /^https:\/\/www\.wocult\.com(\/(?:news|posts)\/[a-z0-9][a-z0-9-]*)$/.exec(String(url || "")); return m ? m[1] : null; };

// LinkedIn slides point to the first comment. The website has none, so those lines come out, as on the first sets (30 December 2026).
const POINTS = /\bfirst comment\b|\blink in (?:the )?comments?\b/i;
export function forSite(a) {
  const cut = (t) => (POINTS.test(t) ? String(t).split(/(?<=[.!?])\s+/).filter((x) => !POINTS.test(x)).join(" ").trim() : t);
  const slides = (a.slides || []).map((x) => {
    const y = { ...x };
    if (y.highlight && POINTS.test(y.highlight)) delete y.highlight;
    if (Array.isArray(y.paragraphs)) { y.paragraphs = y.paragraphs.map(cut).filter(Boolean); if (!y.paragraphs.length) delete y.paragraphs; }
    return y;
  }).filter((y) => y.paragraphs || y.rows?.length || y.highlight || y.drawing_url);
  const out = { ...a, slides };
  if (out.teaser && POINTS.test(out.teaser)) delete out.teaser;
  return out;
}

// What each card says, read out to people who cannot see it.
const end = (v) => { const x = String(v || "").replace(/\s+/g, " ").trim(); return !x ? "" : /[.!?…]["'’”)]*$/.test(x) ? x : `${x.replace(/[,;:]+$/, "")}.`; };
const row = (r) => { const l = String(r.label || "").trim().replace(/[,;:.]+$/, ""), v = String(r.value || "").trim(); return l && v ? `${l}${/[?!]$/.test(l) ? "" : ":"} ${v}` : l || v; };
export const cardAlt = (x) => [end(x.title), ...(x.paragraphs || []).map(end), x.rows?.length ? end(x.rows.map(row).filter(Boolean).join("; ")) : "", end(x.highlight)].filter(Boolean).join(" ");
export const coverAlt = (a) => [end(a.kicker), String(a.title || "").replace(/\s+/g, " ").trim()].filter(Boolean).join(" ");
const dayLabel = (at) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "numeric" }).formatToParts(new Date(at)).map((x) => [x.type, x.value])); return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]}`; };

export function makeCards(d, env, { PEOPLE, BASE, button, storyDate }) {
  const { q, meta, setMeta, log, mail, wf, social } = d;
  const CARDS = env.WEBFLOW_CARDS_COLLECTION_ID, SLIDES = env.WEBFLOW_CARD_SLIDES_COLLECTION_ID;
  const key = (path) => `cards:${path}`, read = async (path) => JSON.parse((await meta(key(path))) || "null");
  const deskStory = (path) => q("SELECT * FROM stories WHERE live_url = ? AND status = 'published'", SITE + path).first();
  // Changes the answer only if nobody else changed it first, so two minutes never make the same set.
  const swap = async (path, was, next) => (await q("UPDATE meta SET value = ? WHERE key = ? AND value = ?", JSON.stringify(next), key(path), was).run()).meta.changes > 0;
  const tell = (s, title, html) => mail(`News on cards: ${title}`, async () => `<p class="m" style="margin:0 0 6px">#${s.id}</p><h1>${escapeHtml(title)}</h1>${html}`).catch(() => ({}));

  // An editor's Yes or No, from the publish page, the story window or the ideas email.
  async function answer(path, said, who) {
    const raw = await meta(key(path)), c = JSON.parse(raw || "null");
    if (["done", "making"].includes(c?.state)) return { ok: false, state: c.state };
    const next = { answer: said, who, at: now(), state: said === "yes" ? "waiting" : "off" };
    const r = raw ? await q("UPDATE meta SET value = ? WHERE key = ? AND value = ?", JSON.stringify(next), key(path), raw).run() : await q("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING", key(path), JSON.stringify(next)).run();
    if (!r.meta.changes) return { ok: false, state: "changed" };
    const s = await deskStory(path);
    if (s) await log(s.id, who, "cards_answer", said === "yes" ? "Yes to News on cards" : "No to News on cards");
    return { ok: true, desk: Boolean(s) };
  }

  // A line at the end of the story window: the answer, and a way to change it until the cards are up.
  async function line(s, who, link) {
    const path = cardsPath(s.live_url); if (!path) return "";
    const c = await read(path), [, kind, slug] = path.split("/"), since = await meta("cards_since");
    // Stories from before the question were decided by hand (31 December 2026), so they are not asked again.
    if (!c && (!since || String(s.published_at) < since)) return "";
    const go = async (said, label) => `<button type="button" class="plain" data-go="${escapeHtml(await link("cards", kind, slug, said, who))}">${label}</button>`;
    const say = (text, buttons = "") => `<div style="border-top:1px solid #CFC7BA;margin-top:18px;padding-top:4px"><p><b>News on cards:</b> ${text}</p>${buttons}</div>`;
    if (!c) return say("not answered yet. Should this story go on it?", `${await go("yes", "Yes")} ${await go("no", "No")}`);
    if (c.state === "done") return say(`yes, it is up. <a href="${SITE}/news-on-cards" target="_blank" rel="noopener">See it</a>`);
    if (c.state === "making") return say("yes. The cards are being made now.");
    if (c.state === "off") return say("no.", await go("yes", "Change to Yes"));
    if (c.state === "none") return say(`yes, but ${escapeHtml(c.why || "there is no LinkedIn carousel to make the cards from")}.`, await go("yes", "Try again"));
    if (c.state === "failed") return say("yes, but the cards could not be made. Ask Claude in the Wocult chat.", await go("yes", "Try again"));
    return say("yes. The cards are made from its LinkedIn carousel once that is posted.", await go("no", "Change to No"));
  }

  const find = async (col, slug) => (await wf(`${col}/items?slug=${encodeURIComponent(slug)}`)).items?.find((i) => i.fieldData?.slug === slug) || null;
  async function upsert(col, fieldData) {
    const had = await find(col, fieldData.slug), body = JSON.stringify({ isDraft: false, isArchived: false, fieldData });
    if (had) { await wf(`${col}/items/${had.id}`, { method: "PATCH", body }); return had.id; }
    const made = await wf(`${col}/items`, { method: "POST", body }); need(made.id, "Webflow did not return the new card."); return made.id;
  }
  async function live(col, ids) {
    if (!ids.length) return;
    const r = await wf(`${col}/items/publish`, { method: "POST", body: JSON.stringify({ itemIds: ids }) });
    need(ids.every((i) => (r.publishedItemIds || []).includes(i)), "Webflow did not confirm that the cards are live.");
  }
  // A set that already exists, such as one made by hand, is only switched on.
  async function switchOn(had) {
    if (!had.fieldData["on-news-on-cards"]) await wf(`${CARDS}/items/${had.id}`, { method: "PATCH", body: JSON.stringify({ isDraft: false, fieldData: { "on-news-on-cards": true } }) });
    await live(SLIDES, had.fieldData.slides || []); await live(CARDS, [had.id]);
    return { item: had.id, count: Number(had.fieldData["card-count"]) || 0 };
  }
  async function sectionLabel(s) {
    if (s.collection !== "news") return s.section === "Affairs (Long View)" ? "The Long View" : s.section;
    return BEATS[(await wf(`${d.collectionId("news")}/items/${s.item_id}`).catch(() => ({}))).fieldData?.beat] || "News";
  }
  // Draws each card as the desk draws the carousel, then adds the set to Webflow and puts it live.
  async function make(s, path, given) {
    const slug = path.split("/")[2], had = await find(CARDS, slug);
    if (had) return switchOn(had);
    const a = forSite(given), label = await sectionLabel(s), keys = await slideImages(env, s.section, storyDate(s), a), n = keys.length, art = (k) => `${BASE}/desk/art/${k}`;
    need(n > 1 && n === a.slides.length + 1, "The carousel has no slides to show.");
    const title = String(a.title || s.title).replace(/\s+/g, " ").trim(), ids = [];
    for (let i = 1; i < n; i++) {
      const x = a.slides[i - 1], alt = cardAlt(x);
      ids.push(await upsert(SLIDES, { name: `${s.id}-${i + 1} ${x.title || title}`.slice(0, 250), slug: `s${s.id}-${i + 1}`, position: i + 1, "count-label": `${i + 1} of ${n}`, "top-label": label, title: x.title || "", card: { url: art(keys[i]), alt }, "card-alt": alt }));
    }
    const alt = coverAlt(a);
    const item = await upsert(CARDS, { name: title.slice(0, 250), slug, "story-link": SITE + path, "section-label": label, published: s.published_at, "date-label": dayLabel(s.published_at), "card-count": n, cover: { url: art(keys[0]), alt }, "cover-alt": alt, "desk-story-id": s.id, slides: ids, "on-news-on-cards": true });
    await live(SLIDES, ids); await live(CARDS, [item]);
    return { item, count: n };
  }

  // Every minute: each Yes waits for its story's LinkedIn carousel, then becomes a set of cards. One set a minute at most.
  async function run() {
    if (!(await meta("cards_since"))) await setMeta("cards_since", now());
    if (!CARDS || !SLIDES) return;
    const { results } = await q(`SELECT key, value FROM meta WHERE key LIKE 'cards:/%' AND (value LIKE '%"state":"waiting"%' OR value LIKE '%"state":"making"%') ORDER BY key`).all();
    for (const r of results) {
      const c = JSON.parse(r.value), path = r.key.slice(6), s = await deskStory(path);
      if (c.state === "making" && c.since > ago(20)) continue;
      if (c.after && c.after > now()) continue;
      const settle = async (state, why, html) => { if ((await swap(path, r.value, { ...c, state, why })) && s) { await log(s.id, "claude", "cards_none", why); await tell(s, s.title, html); } };
      let given = null;
      if (s) {
        const li = await social(s.id, "linkedin"), sent = ["posting", "posted", "post_unsure"].includes(li?.status), pick = await meta(`social_post:${s.id}`);
        if (!sent || !pick) {
          if ((await meta(`skip:linkedin:${s.id}`)) && !sent) { await settle("none", "LinkedIn was dropped for this story, so there is no carousel", "<p>You said yes to News on cards. LinkedIn was dropped for this story, so there is no carousel to make the cards from.</p><p>If you still want cards for it, ask Claude in the Wocult chat.</p>"); continue; }
          if (!c.told && c.at < ago(WAIT_DAYS * 1440)) { if (await swap(path, r.value, { ...c, told: true })) await tell(s, s.title, `<p>You said yes to News on cards, but its LinkedIn carousel has not gone out yet, so there are no cards. They follow as soon as it is posted.</p><p>To keep it off News on cards, say No in the story window.</p>`); }
          continue;
        }
        const posts = JSON.parse(li.posts || "[]"), n = JSON.parse(pick).n ?? 0, p = posts[n]?.format === "carousel" ? posts[n] : posts.find((x) => x.format === "carousel");
        if (!p?.given?.slides?.length) { await settle("none", "its LinkedIn post was a single picture, not a carousel", "<p>You said yes to News on cards, but this story's LinkedIn post was a single picture and no carousel was made, so there are no cards.</p><p>If you still want cards for it, ask Claude in the Wocult chat.</p>"); continue; }
        given = p.given;
      }
      const mine = { ...c, state: "making", since: now(), tries: (c.tries || 0) + (c.state === "making" ? 1 : 0) }, kept = { answer: c.answer, who: c.who, at: c.at };
      if (!(await swap(path, r.value, mine))) continue;
      try {
        if (!s) {
          // Published outside the desk, so there is no carousel here. A set made by hand is switched on.
          const had = await find(CARDS, path.split("/")[2]);
          await setMeta(key(path), JSON.stringify(had ? { ...kept, state: "done", item: (await switchOn(had)).item, made_at: now() } : { ...kept, state: "none", why: "it went live outside the desk, so there is no carousel to make the cards from" }));
          return;
        }
        const x = await make(s, path, given);
        await setMeta(key(path), JSON.stringify({ ...kept, state: "done", item: x.item, cards: x.count, made_at: now() }));
        await log(s.id, "claude", "cards_up", `${x.count} cards`);
        await tell(s, s.title, `<p>It is now on News on cards${x.count ? `, as ${x.count} cards` : ""}, on the Affairs page and on its own page.</p>${button(`${SITE}/news-on-cards`, "See News on cards", true)}`);
      } catch (e) {
        const tries = (mine.tries || 0) + 1, why = String(e.message || e).slice(0, 300);
        await setMeta(key(path), JSON.stringify(tries < 3 ? { ...kept, told: c.told, state: "waiting", tries, after: new Date(Date.now() + 10 * 60000).toISOString(), error: why } : { ...kept, state: "failed", tries, error: why }));
        if (s) await log(s.id, "claude", "cards_failed", why);
        if (s && tries >= 3) await tell(s, s.title, `<p>The cards for News on cards could not be made.</p><p>${escapeHtml(why)}</p><p>Ask Claude in the Wocult chat to look at it.</p>`);
      }
      return;
    }
  }

  return { answer, line, run, read };
}
