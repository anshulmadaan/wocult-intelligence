// The desk's own picture maker, for when Canva has no credits left (Anshul, 29 December 2026: a story must never wait on Canva).
// It uses Cloudflare's own models inside the free daily allowance, and stops before that is used up, so it can never cost money.
import { ToolError, hmac, need } from "./lib.js";

const NINE = "@cf/black-forest-labs/flux-2-klein-9b", FOUR = "@cf/black-forest-labs/flux-2-klein-4b", FREE = 9500;
const SIZES = { portrait: [1088, 1360], landscape: [1600, 896], drawing: [1088, 720] };
// Cloudflare's prices, turned into its free units ($0.011 for 1,000), rounded up.
const cost = (model, [w, h], pictures) => { const mp = (w * h) / 1048576; return Math.ceil(model === NINE ? 1364 + 182 * Math.max(0, mp - 1) + 182 * pictures : 105 + 105 * Math.ceil(mp * 4) + 25 * pictures); };
const bytesOf = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
export const b64Of = (b) => { let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const isJpg = (b) => b[0] === 0xff && b[1] === 0xd8;

async function asJpg(env, b, w, h, quality = 90) {
  const type = b[0] === 0x89 ? "png" : isJpg(b) ? "jpeg" : "webp", html = `<!doctype html><body style="margin:0"><img src="data:image/${type};base64,${b64Of(b)}" style="display:block;width:${w}px;height:${h}px;object-fit:cover" onload="document.body.dataset.ready=1"></body>`;
  const r = await env.BROWSER.quickAction("screenshot", { html, viewport: { width: w, height: h }, waitForSelector: { selector: "body[data-ready]", timeout: 20000 }, screenshotOptions: { type: "jpeg", quality } });
  need(r.ok, `The picture was made but could not be saved as jpg (${r.status}). Try again in a minute.`); return new Uint8Array(await r.arrayBuffer());
}
// Every hand-drawn picture is shown an approved drawing, so that they all look like one hand made them. A small copy is kept.
const STYLE = "style-drawing.jpg", MASTER = "D9PMXKPG23PD0RihSO-nI0_ZETp6yQzqKR716cvCGeU.jpg";
async function styleSample(env) {
  const kept = await env.DESK_ART.get(STYLE); if (kept) return new Uint8Array(await kept.arrayBuffer());
  const master = await env.DESK_ART.get(MASTER); if (!master) return null;
  const small = await asJpg(env, new Uint8Array(await master.arrayBuffer()), 496, 279, 85); await env.DESK_ART.put(STYLE, small, { httpMetadata: { contentType: "image/jpeg" } }); return small;
}

export const ASK = /^make (portrait|landscape|drawing)( light)?:\s*([\s\S]{30,})$/i;
export async function paint(env, { meta, setMeta }, text) {
  const m = ASK.exec(text.trim()); need(m, "Write make portrait:, make landscape: or make drawing:, and then the whole prompt.");
  need(env.AI, "The picture maker is not connected.");
  const kind = m[1].toLowerCase(), size = SIZES[kind], drawn = kind === "drawing" || /hand-drawn/i.test(m[3]), sample = drawn ? await styleSample(env).catch(() => null) : null;
  const day = new Date().toISOString().slice(0, 10), key = `paint_used:${day}`, used = Number((await meta(key)) || 0);
  const list = (m[2] ? [FOUR] : [NINE, FOUR]).filter((x) => used + cost(x, size, sample ? 1 : 0) <= FREE);
  need(list.length, "The free pictures for today are used up. More come at 5:30 am Indian time. Do not wait for them: use one of our own pictures again, a carousel or number post, or a licensed photograph, and say so in the note.");
  let last = "";
  for (const model of list) {
    // Counted before it is made, so that a run cut off half way is never free twice.
    await setMeta(key, String(Number((await meta(key)) || 0) + cost(model, size, sample ? 1 : 0)));
    const form = new FormData(); form.append("prompt", m[3]); form.append("width", String(size[0])); form.append("height", String(size[1]));
    if (sample) form.append("input_image_0", new Blob([sample], { type: "image/jpeg" }), "style.jpg");
    const sent = new Response(form);
    try {
      const r = await env.AI.run(model, { multipart: { body: sent.body, contentType: sent.headers.get("content-type") } }), raw = bytesOf(r.image);
      need(raw.length > 5000, "The picture came back empty.");
      const b = isJpg(raw) ? raw : await asJpg(env, raw, ...size), sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join(""), name = `${await hmac(env.DESK_LINK_KEY, `picture|${sum}`)}.jpg`;
      await env.DESK_ART.put(name, b, { httpMetadata: { contentType: "image/jpeg" } });
      const left = FREE - Number((await meta(key)) || 0);
      return { name, kb: Math.round(b.length / 1024), made_with: model === NINE ? "the better model" : "the lighter model", pictures_left_today: Math.max(0, Math.floor(left / cost(NINE, size, 0))) + " of the better kind, or " + Math.max(0, Math.floor(left / cost(FOUR, size, 0))) + " of the lighter kind", picture: b.length < 900000 ? b64Of(b) : null };
    } catch (e) { last = String(e.message || e).slice(0, 200); if (/neurons|allocation|3036/i.test(last)) { await setMeta(key, String(FREE)); break; } }
  }
  throw new ToolError(`The picture maker did not answer properly: ${last}. Try once more. If it fails again, use a licensed photograph or a number post, and say so in the note.`);
}
