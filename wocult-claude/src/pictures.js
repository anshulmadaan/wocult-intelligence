// The kind of picture each section uses, from the Wocult photo guide (Anshul, 27 December 2026).
// The desk gets the rule with every story it takes, and a draft with the wrong kinds of picture is refused.
import { need, hmac } from "./lib.js";
import { DARK_ACCENTS } from "./art.js";

export const KINDS = ["photo", "object", "illustration"];
const OBJECT = "one object on a plain colour, carrying the idea of the story. Use a licensed photograph that really looks like that, or make a photo-style still life with Canva. No people";
// Hand-drawn editorial illustration, chosen by Anshul on 29 December 2026, in dark blue line. Invented people are allowed in it. Never for news briefs, and Unwind keeps its posters.
export const DRAWING = "MAHfEHlsxPk";
const DRAWN = "Witty editorial illustration for an intelligent magazine. Hand-drawn in loose, confident brush-pen line of uneven thickness in one very dark navy blue (#14275C), with flat coral-red and butter-yellow gouache shapes that do not quite fill the lines, a little dry-brush texture, on a completely plain pure white background. Very few details, dry humour, lots of empty space. THE SCENE: [WHO IS DOING WHAT, with the joke, in one or two plain sentences.] Deadpan faces, simple features. The scene is complete, nothing cropped. No text, no letters, no numbers, no logos, no dots pattern, no gradient, not a photograph, not 3D.";
const DRAW = `HAND-DRAWN ILLUSTRATIONS. Use them when a story is about people, habits or kinds of situation, and the drawing can say it with dry humour: a man asleep at his desk whose charging cable stops just short of the socket (tired in spite of rest); a woman sitting in a giant coffee cup as if it were a bath, pouring one more (living on coffee). The joke comes from the fact, is kind to the reader and needs no caption. The people are invented, Indian unless the story is about somewhere else, and different in age, sex and build. Never draw a real person or anyone who could be taken for one, a real place, a real event or a company's logo. Never use them for a death, a job loss, harassment, illness or someone's distress. Prompt, changing only the part in square brackets: "${DRAWN}" Always add imageReferences with the MEDIA id ${DRAWING}, and start the prompt with "In exactly the same drawing style, line and colours as the reference image, a new scene.", so that every drawing looks like one hand made it. Make them one at a time: if Canva says that credits are cooling down, wait a minute and try again.`;
const RULES = {
  "News brief": { kinds: ["photo"], text: "Three real, licensed photographs that fit the news, each with its credit. Never an illustration and never AI." },
  "Work Culture": { kinds: ["photo", "object", "illustration"], text: `Real documentary photographs, licensed and credited, or ${OBJECT}. One or more of the three may be a hand-drawn illustration where it suits the story.` },
  "Unwind": { kinds: ["illustration"], text: "Bright poster-style illustrations, made with Canva as explained below. All three are posters, each showing a different scene or idea. No stock photos. Only when real pictures are the point of the story, such as a film review or a list of named restaurants, may a photo be used: then say why in why_other_pictures." }
};
const rule = (section) => RULES[section] || { kinds: ["object", "illustration"], text: `Pictures of ${OBJECT}. Different objects, not one object three times. One of the three may be a hand-drawn illustration where it suits the story.` };
const STYLE = "Contemporary risograph-style poster illustration in the spirit of a lively modern campus event poster. [THE SCENE, in one or two plain sentences.] Bold flat shapes, a limited palette of tomato red, cobalt blue, bubblegum pink, mint green and sunflower yellow on a warm cream background, visible riso grain and slight colour misregistration, simple rounded characters with minimal facial features, joyful, warm and youthful, subject centred with generous space around it. No text, no letters, no numbers, no logos, no watermark.";
const FRAME = "DAHe7pNNVgE";
const MAKE = `HOW TO MAKE A PICTURE WITH CANVA. 1) Call generate-image three times, each with aspectRatio LANDSCAPE_16_9 and its own scene, then get-generate-image-job until each is ready, and keep the MEDIA ids. For a poster use this prompt, changing only the part in square brackets: "${STYLE}" For objects only, say "No people" too. For a still life ask for a photo-style picture of the one object on one plain colour, soft daylight, room to breathe, no people, no text and no logos. For a sensitive story such as burnout, layoffs or a difficult manager, ask for a soft editorial illustration in one calm, muted palette instead. Never draw a real person, a real place or a real event: show the idea. 2) Open the design ${FRAME} with read-design (open_transaction true, fields design_content). It has three pages, each with one picture. With edit-design-v2 put one new picture on each page with update_fill({ locator_id, asset_type: "image", asset_id, alt_text }), then commit. Add nothing else to the pages. 3) export-design ${FRAME} as jpg, quality 85, width 1600, height 900. 4) Give each address it returns to desk_save_picture straight away, because they expire. Use the address that returns in the Webflow draft and in desk_send_draft. 5) Look at all three before sending: right subject, no stray letters, no odd hands or faces. If one is poor, make it again. If Canva does not work, do not quietly use stock photos: say so in why_other_pictures and in the note.`;

export const pictureRule = (section) => `This comes from the photo guide and wins over any other instruction about pictures. ${rule(section).text}${rule(section).kinds.join() === "photo" ? "" : ` ${MAKE}`}${["News brief", "Unwind"].includes(section) ? "" : ` ${DRAW} For a story picture ask for LANDSCAPE_16_9.`}`;
export function checkKinds(section, pictures, why) {
  const { kinds, text } = rule(section), wrong = pictures.filter((p) => !kinds.includes(p.kind));
  need(section !== "News brief" || !wrong.length, `News briefs use real photographs only. ${text}`);
  need(!wrong.length || why.trim().length > 20, `The photo guide sets another kind of picture for ${section}. ${text} If this story truly needs something else, give the reason in why_other_pictures.`);
  need(pictures.every((p) => p.kind !== "illustration" || isOurs(p.url)), "Illustrations are our own. Make them with Canva and save them with desk_save_picture.");
}

// Posts for LinkedIn and Instagram. Anshul chose this standard on 28 December 2026: one idea, one object, one colour.
const FRAME_SOCIAL = "DAHfBEQdHPE", FRAME_DRAWN = "DAHfENYL-38";
const DRAWN_POSTS = `A THIRD LOOK, for LinkedIn and Instagram: "drawn" (picture: drawing), a hand-drawn illustration under the words on a light page. It is best as a carousel for a story that sorts people, habits or situations into kinds. The cover asks about the reader, for example Which one are you? Every slide after it has a short name as its title, one paragraph of 40 words at most and its own drawing in drawing_url, so that any one slide makes sense alone. Never invent the kinds: they must come from the story, and if a study found them, say how sure it is. Use it for one of the three posts when the story suits it, and not otherwise. ${DRAW} Ask for LANDSCAPE_3_2. Then open the design ${FRAME_DRAWN}, which has six pages, put one drawing on each page with update_fill, commit, export-design as jpg, quality 90, width 1080, height 720, only the pages you filled, and give each address to desk_save_picture. The cover's drawing is photo_url. Leave lettering and accent out, and give the credit Illustration by Wocult.`;
const IDEA = `Give each picture ONE idea that tells the story without words: two things joined, or one thing changed, so that a reader gets it in a second and smiles or winces. Good examples: an umbrella whose handle is a house key (a home loan and insurance); a paper plane folded from money with most of it cut away (the pay cut of coming home). Weak: a calculator for a money story, a gavel for a law story, a laptop for an office story. Write down ten ideas, throw away the obvious ones and make the best three. If the idea needs explaining, it is the wrong idea. Never make light of a death, a job loss or someone's distress: use one quiet object instead. No people, hands or faces, and never a real place, event, company logo or banknote.`;
const MAKE_SOCIAL = `HOW TO MAKE IT WITH CANVA. 1) Call generate-image with aspectRatio PORTRAIT_4_5 for each picture and use this prompt, changing only the parts in square brackets: "Premium editorial still-life photograph for the cover of an intelligent current-affairs magazine. [THE IDEA: the one object, described exactly.] One object only, on a seamless [ONE STRONG COLOUR] background, directional studio light with one long, soft shadow, real materials, fine detail, rich colour. [For look full: the object sits in the lower half and the top 40 per cent is empty background. For look panel: the object sits in the middle with space all round.] No people, no hands, no text, no letters, no numbers, no logos, no watermark." Use a different colour for each picture. Then call get-generate-image-job until each is ready and keep the MEDIA ids. 2) Open the design ${FRAME_SOCIAL} with read-design (open_transaction true, fields design_content). It has three pages, each with one picture. Put a new picture on each page with update_fill({ locator_id, asset_type: "image", asset_id, alt_text }) in edit-design-v2, then commit. Add nothing else. 3) export-design ${FRAME_SOCIAL} as jpg, quality 88, width 1080, height 1350. 4) Give each address to desk_save_picture straight away and use the address it returns as photo_url. 5) Look at it hard. If it looks like stock, clip art or a toy, if the object is not clear at once, or if anything is melted, doubled or lettered, make it again.`;
export function socialPictures(section) {
  const looks = `Two looks, chosen by Anshul: "panel" (the picture above a black panel with the words) and "full" (one picture fills the post with the headline on it). Use both across the three posts, so that the editors have a choice. Above the headline goes a kicker: two to five words, dry and clever, never a pun for its own sake, and plain when the news is serious. The headline itself always says the news plainly. The teaser is one short line in italics, only if it adds something. Never add anything else to the picture.`;
  if (section === "Unwind") return "Unwind's look is fixed: the headline on cream above a bright poster-style illustration. Use the story's own poster, or another made the same way for a second post, and give a kicker and, if it helps, a teaser. Leave look, lettering and accent out.";
  if (section === "News brief") return `${looks} News briefs use real, licensed photographs only (picture: photo), chosen with the same care: one clear subject, a calm background, strong light and room for the words. No crowded, dull or obviously staged stock. For look full, choose a photo with a quiet top. Never an AI picture.`;
  return `${looks} The picture is an idea picture that we make (picture: idea). ${IDEA} Say the idea in one plain sentence in the idea field; the editors see it.${section === "Work Culture" ? " A real, licensed documentary photograph (picture: photo) is also fine here when it is truly strong." : ""} ${MAKE_SOCIAL} ${DRAWN_POSTS}`;
}
export function checkSocialPictures(section, posts, first) {
  const seen = posts.map((p, n) => ({ ...p, n: n + 1 })).filter((p) => p.format !== "number");
  for (const p of seen) {
    need(p.kicker, `Post ${p.n} needs a kicker, the small line above the headline.`);
    const drawings = (p.slides || []).filter((x) => x.drawing_url), drawn = p.look === "drawn" || p.picture === "drawing" || drawings.length;
    need(!drawn || !["Unwind", "News brief"].includes(section), `Hand-drawn illustrations are not used for ${section === "Unwind" ? "Unwind, which keeps its posters" : "news briefs, which use real photographs"}.`);
    need(!drawn || (p.look === "drawn" && p.picture === "drawing"), `Post ${p.n}: look drawn and picture drawing go together.`);
    need(!drawn || (isOurs(p.photo_url) && drawings.every((x) => isOurs(x.drawing_url))), `Post ${p.n}: make the drawings with Canva and save them with desk_save_picture.`);
    need(!drawn || p.idea, `Post ${p.n}: say the idea of the cover drawing in one plain sentence in idea.`);
    for (const x of drawn ? p.slides || [] : []) need(x.drawing_url, `Post ${p.n}, slide "${x.title}" needs its own drawing in drawing_url.`), need((!x.rows?.length && !x.highlight && (x.paragraphs || []).join(" ").split(/\s+/).length <= 45), `Post ${p.n}, slide "${x.title}": a slide with a drawing takes 40 words at most and no list or box.`);
    if (section === "Unwind" || drawn) continue;
    need(p.look && p.picture, `Post ${p.n} needs look (panel, full or drawn) and picture (photo, idea or drawing).`);
    need(section !== "News brief" || (p.picture === "photo" && !isOurs(p.photo_url)), "News briefs use real, licensed photographs only, on social posts too.");
    need(section === "News brief" || section === "Work Culture" || p.picture === "idea", `Posts for ${section} use an idea picture or a drawing that we make, not a stock photo. ${IDEA}`);
    need(p.picture !== "idea" || isOurs(p.photo_url), `Post ${p.n}: make the idea picture with Canva and save it with desk_save_picture.`);
    need(p.picture !== "idea" || p.idea, `Post ${p.n}: say the idea of the picture in one plain sentence in idea.`);
    const dark = p.look === "full" && p.lettering === "dark";
    need(!p.accent || dark === DARK_ACCENTS.includes(p.accent), `Post ${p.n}: ${dark ? "dark lettering takes blue or red" : "light lettering takes gold, coral, peach, mint or pink"} as its accent.`);
  }
  need(section === "Unwind" || !first || seen.length < 2 || new Set(seen.map((p) => p.look)).size > 1, "Use both looks, panel and full, or one of them and drawn, across the posts, so that the editors have a choice.");
}

const HOME = "https://wocult-claude.anmadaan.workers.dev/desk/art/";
export const isOurs = (url) => String(url).startsWith(HOME);
// Canva's download addresses expire within hours, so the desk keeps its own copy. Only Canva's download address is read.
export async function keepPicture(env, address) {
  let u; try { u = new URL(address); } catch { u = null; }
  need(u?.protocol === "https:" && u.hostname === "export-download.canva.com" && !u.port && !u.username, "Give the download address that Canva's export-design returned, exactly as it came.");
  const r = await fetch(u.href, { redirect: "manual" }).catch(() => null);
  need(r?.ok, "Canva's download address did not open. Export the design again and save it straight away.");
  need(/^image\/jpeg/.test(r.headers.get("content-type") || ""), "Export it from Canva as jpg.");
  const bytes = await r.arrayBuffer(), b = new Uint8Array(bytes);
  need(b.length > 5000 && b.length <= 4000 * 1024 && b[0] === 0xff && b[1] === 0xd8, "The picture must be a jpg under 4 MB.");
  const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const key = `${await hmac(env.DESK_LINK_KEY, `picture|${sum}`)}.jpg`;
  await env.DESK_ART.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  return { url: HOME + key, kb: Math.round(b.length / 1024) };
}
