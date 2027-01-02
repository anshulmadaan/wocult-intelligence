// A single post or a carousel? Asked before any LinkedIn or Instagram post is made, and Canva is used only when nothing we have will do
// (Anshul, 2 January 2027): "we need to limit the Canva usage AI and use it only when it is necessary." And Instagram takes LinkedIn's pictures.
import { escapeHtml } from "./lib.js";
import { isOurs } from "./pictures.js";

export const FORMATS = { single: "a single post", carousel: "a carousel" };
// How many versions to choose from. Carousels are longer to write and draw, so there are two.
export const HOW_MANY = { single: 3, carousel: 2 };
export const readFormat = (form) => (Object.hasOwn(FORMATS, String(form?.get("format"))) ? { format: String(form.get("format")), fresh: form.get("fresh") === "yes" } : null);
// What the editor chose for a network, or null for work asked for before this question existed.
export async function formatOf(q, id, log) {
  const e = await q("SELECT text FROM events WHERE story_id = ? AND type = ? ORDER BY id DESC LIMIT 1", id, `${log}_requested`).first();
  try { const v = JSON.parse(e?.text || "null"); return v && FORMATS[v.format] ? v : null; } catch { return null; }
}

// News briefs use real photographs, which never come from Canva.
export const askFormat = (action, name, { brief, cards, more = "" }) => `<h2 class="part" style="margin-top:0">${name}: a single post or a carousel?</h2><p><b>A single post</b> is one picture with a headline. You get ${HOW_MANY.single} to choose from. <b>A carousel</b> is a set of slides to swipe through. You get ${HOW_MANY.carousel}.</p>${cards ? "<p><b>You said yes to News on cards for this story.</b> The cards are made from the LinkedIn carousel, so choose a carousel if you still want them.</p>" : ""}<form method="post" action="${escapeHtml(action)}"><label for="n">Anything we should know? (optional)</label><textarea id="n" name="note" maxlength="5000" style="min-height:80px"></textarea>${brief ? "" : `<p><label style="font-weight:400"><input type="checkbox" name="fresh" value="yes" style="width:auto;margin-right:8px">Make new pictures with Canva. Leave this empty and we use the pictures this story already has.</label></p>`}<button name="format" value="single" style="margin-right:8px">A single post</button><button name="format" value="carousel" style="margin-right:8px">A carousel</button>${more}</form>`;

// Pictures this story already has: the three from its draft, and those in its posts for the other network.
export async function picturesWeHave(q, s, section) {
  const kept = JSON.parse((await q("SELECT value FROM meta WHERE key = ?", `pictures:${s.id}:${s.version}`).first())?.value || "[]"), out = new Map();
  const add = (url, x) => { if (/^https:\/\//.test(url || "") && !out.has(url)) out.set(url, { url, ...x }); };
  for (const p of kept) add(p.url, { shows: p.alt, credit: p.credit, kind: p.kind, from: "the story" });
  for (const t of ["social", "instagram"]) for (const p of JSON.parse((await q(`SELECT posts FROM ${t} WHERE story_id = ?`, s.id).first())?.posts || "[]")) { const g = p.given || {}; add(g.photo_url, { shows: g.idea || p.alt, credit: g.photo_credit, kind: g.picture || "photo", look: g.look, from: t === "social" ? "the LinkedIn posts" : "the Instagram posts" }); for (const x of g.slides || []) add(x.drawing_url, { shows: x.title, credit: g.photo_credit, kind: "drawing", from: "a slide" }); }
  // Outside news briefs and Work Culture, posts take only our own pictures.
  return [...out.values()].filter((p) => (section === "News brief" ? !isOurs(p.url) : section === "Work Culture" || isOurs(p.url)));
}

const SHAPE = {
  single: "The editor chose A SINGLE POST. Write three, with clearly different angles, each one picture (format photo) or one big number (format number). No carousels.",
  carousel: "The editor chose A CAROUSEL. Write two, with clearly different angles, both with format carousel. No single posts."
};
export function howFormat(brief, have, section) {
  const news = section === "News brief";
  const pictures = news ? `Use the real photographs in pictures_we_have first. Look for another licensed photograph only if none suits an angle. Never use Canva or AI.`
    : brief.fresh ? "The editor asked for new pictures, so Canva may be used, as the pictures rule says. Make one picture for each post and no spares. Plan each one fully before you call generate-image, and make one again only if it is broken."
    : have.length ? "DO NOT USE CANVA'S AI, and do not use the desk's own picture maker. Take every picture from pictures_we_have: they are finished and approved in style. Look at each one first. Use a different one for each post where you can. They are wide, so look panel usually suits them best; set photo_focus so that the subject stays in view. Give picture as idea for one of our own pictures (photo for a real photograph), and say its idea in one sentence. If no picture suits an angle, make that post a big number, or change the angle. If the editor wants something new, they will ask."
    : "This story has no picture we can use again. Make ONE new picture with Canva, as the pictures rule says, and use it for every post. Plan it fully before you call generate-image, and make it again only if it is broken.";
  return `${SHAPE[brief.format]} This wins over the rulebook's and any other instruction about how many posts to send and of which kind. ${pictures}${brief.format === "carousel" ? " A carousel needs one picture only, for its cover. Look drawn, with a drawing on every slide, only when the editor asks for it." : ""}`;
}
// What is wrong with the posts, or nothing.
export function checkFormat(brief, posts, have, changing) {
  const fresh = new Set(posts.flatMap((p) => [p.photo_url, ...(p.slides || []).map((x) => x.drawing_url)]).filter((u) => isOurs(u) && !have.some((h) => h.url === u)));
  if (changing) return "";
  if (posts.length !== HOW_MANY[brief.format]) return `The editor chose ${FORMATS[brief.format]}. Send ${HOW_MANY[brief.format]} ${brief.format === "single" ? "single posts" : "carousels"}.`;
  const other = posts.findIndex((p) => (p.format === "carousel") !== (brief.format === "carousel"));
  if (other >= 0) return `The editor chose ${FORMATS[brief.format]}, and post ${other + 1} is ${brief.format === "single" ? "a carousel" : "a single post"}.`;
  if (!brief.fresh && fresh.size > (have.length ? 0 : 1)) return have.length ? `Use the pictures this story already has, in pictures_we_have: the editor did not ask for new ones. Not one of them: ${[...fresh].join(", ")}` : "One new picture is enough here. Use the same one for every post.";
  return "";
}

// The Instagram page when LinkedIn has been started: its posts are used again, with the same pictures and nothing new from Canva.
export const fromLinkedIn = (list) => `<h2 class="part" style="margin-top:0">Instagram: a post or a reel?</h2><p><b>A post</b> uses the LinkedIn pictures and words again. No new pictures are made, and it is ready in about half a minute. <b>A reel</b> is a short video. You tell us the story it should tell.</p>${list.map((x) => `<form method="post" action="${escapeHtml(x.url)}" style="margin:0 0 10px"><input type="hidden" name="instagram" value="yes"><button>${list.length > 1 ? `Use angle ${x.n + 1}: ${escapeHtml(x.angle)}` : "Create a post"}</button></form>`).join("")}`;
export const linkedInFirst = `<h2 class="part" style="margin-top:0">Instagram: a post or a reel?</h2><p><b>A post:</b> the LinkedIn posts are being made now, and Instagram uses the same pictures. Come back here when they are ready.</p><p><b>A reel</b> can start now.</p>`;
