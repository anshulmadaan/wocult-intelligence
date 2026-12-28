// The fixed template for LinkedIn and Instagram artwork. Claude supplies words and a photo; the look never changes from here.
// Drawn by Cloudflare's browser, kept in the DESK_ART bucket, and served from unguessable addresses.
import { ToolError, need, hmac, escapeHtml } from "./lib.js";
import { serif, sans, sansBold, speck, markDark, markLight, w48 } from "./artAssets.js";

const INK = "#15161a", CREAM = "#fff3df", SUN = "#ffc93c", BLUE = "#1f4eb0", RED = "#d93a24", MINT = "#a9dfc3", PINK = "#f7b3c2";
// Section: background, text, accent, text on the accent.
const BLACK = ["#000000", "#ffffff", SUN, INK];
const THEME = { "News brief": BLACK, "Affairs": [BLUE, "#ffffff", SUN, INK], "Signals": [MINT, INK, "#c9301c", "#ffffff"], "Worklife Playbook": [RED, "#ffffff", CREAM, INK], "Work Culture": [PINK, INK, BLUE, "#ffffff"], "Legally Yours": BLACK };
const UNWIND = [[SUN, INK, "#c9301c", "#ffffff"], [BLUE, "#ffffff", SUN, INK], [PINK, INK, BLUE, "#ffffff"], [MINT, INK, "#c9301c", "#ffffff"], [RED, "#ffffff", CREAM, INK]];
export const label = (section) => section.replace(/ \(.*\)$/, "");
const theme = (section, n) => (section === "Unwind" ? UNWIND[n % UNWIND.length] : THEME[label(section)] || BLACK);

// Keeps dates and amounts on one line.
const t = (v) => escapeHtml(v).replace(/(\d+) (January|February|March|April|May|June|July|August|September|October|November|December|am|pm|days|lakh|crore|per cent)\b/g, "$1&nbsp;$2").replace(/\bRs (?=\d)/g, "Rs&nbsp;");
const uri = (type, data) => `data:${type};base64,${data}`;
const CSS = `@font-face{font-family:M;font-weight:900;src:url(${uri("font/woff2", serif)})}@font-face{font-family:D;font-weight:500;src:url(${uri("font/woff2", sans)})}@font-face{font-family:D;font-weight:700;src:url(${uri("font/woff2", sansBold)})}
@page{size:1080px 1350px;margin:0}*{margin:0;box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}body{width:1080px}
.s{--k:1;--b:1;width:1080px;height:1350px;position:relative;overflow:hidden;break-after:page;font:500 calc(52px*var(--k))/1.4 D}.s:last-child{break-after:auto}
.top{position:absolute;left:76px;right:76px;top:66px;display:flex;justify-content:space-between;font:700 34px/1.3 D}
.flow{position:absolute;left:76px;right:76px;top:150px;bottom:170px;display:flex;flex-direction:column}.flow p{text-wrap:pretty}.flow p+p{margin-top:calc(34px*var(--k))}
h1{font:900 calc(92px*var(--k))/1.17 M;letter-spacing:-.015em;text-wrap:balance}h1.gap{margin-bottom:calc(48px*var(--k))}
.big{font:900 calc(330px*var(--b))/1.1 M;letter-spacing:-.04em;margin:calc(70px*var(--k)) 0 calc(56px*var(--k)) -4px;white-space:nowrap;width:max-content}.line{font-size:calc(76px*var(--k));line-height:1.26}.note{font-size:calc(50px*var(--k));margin-top:calc(52px*var(--k))}
img.ph{flex:1;min-height:440px;width:100%;border-radius:18px;object-fit:cover;margin-top:calc(44px*var(--k))}
.mark{position:absolute;right:76px;bottom:52px;display:flex;align-items:center;gap:16px}.mark svg{width:62px;height:62px}.mark img{width:210px;display:block}.c{position:absolute;left:76px;bottom:62px;width:600px;font:500 25px/1.35 D}.sp{position:absolute;inset:0;background:url(${uri("image/png", speck)}) 0 0/540px}
.rows{margin-top:calc(8px*var(--k));border-bottom:4px solid currentColor}.row{display:flex;justify-content:space-between;align-items:center;gap:40px;padding:calc(34px*var(--k)) 0;border-top:4px solid currentColor;font:500 calc(48px*var(--k))/1.3 D}.row b{font:900 calc(74px*var(--k))/1.1 M;text-align:right;white-space:nowrap}.row.one{font-weight:700}p+.rows{margin-top:calc(44px*var(--k))}
.box{border-radius:18px;padding:40px 44px;font:700 calc(48px*var(--k))/1.34 D;margin:auto 0 24px}.pad{height:44px;flex:none}
body.sheet{width:1668px;display:grid;grid-template-columns:repeat(3,540px);gap:24px;background:#FAF7F2}body.sheet .s{zoom:.5}`;
// Shrinks the text of a slide until it fits. The page is marked ready only when every slide fits and every picture has loaded.
const FIT = `(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()));let ok=true;for(const s of document.querySelectorAll('.s')){const f=s.querySelector('.flow'),b=s.querySelector('.big');let k=1,w=1;if(b)while(b.offsetWidth>930&&w>.25)s.style.setProperty('--b',w-=.02);while(f.scrollHeight>f.clientHeight+1&&k>.66)s.style.setProperty('--k',k-=.02);if(f.scrollHeight>f.clientHeight+1||f.scrollWidth>f.clientWidth+2)ok=false}document.body.setAttribute(ok?'data-ready':'data-too-long','1')})()`;

// White W on a black disc, or the reverse beside the white wordmark, as in the Wocult Radio logo.
const logo = (light) => `<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="100" fill="${light ? "#fff" : "#111"}"/><path transform="translate(33.41 53.69) scale(.93)" fill="${light ? "#111" : "#fff"}" d="${w48}"/></svg>`;
function slide(section, n, right, foot, inner) {
  const [bg, fg] = theme(section, n);
  return `<section class="s" style="background:${bg};color:${fg}"><div class="sp" style="opacity:${bg === "#000000" ? 0.28 : 0.55}"></div><div class="top"><span>${escapeHtml(label(section))}</span><span>${escapeHtml(right)}</span></div><div class="flow">${inner}</div><p class="c">${t(foot)}</p><div class="mark">${logo(fg !== INK)}<img alt="" src="${uri("image/png", fg === INK ? markDark : markLight)}"></div></section>`;
}
const box = (section, n, text) => { const [, , ac, on] = theme(section, n); return `<div class="pad"></div><div class="box" style="background:${ac};color:${on}">${t(text)}</div>`; };
const photo = (section, right, o) => slide(section, 0, right, o.photo_credit, `<h1>${t(o.title)}</h1><img class="ph" alt="" src="${escapeHtml(o.photo_url)}" style="object-position:${o.photo_focus?.x ?? 50}% ${o.photo_focus?.y ?? 50}%">`);

export function slides(section, date, a) {
  if (a.format === "photo") return [photo(section, date, a)];
  if (a.format === "number") return [slide(section, 0, date, a.source, `<div class="big" style="color:${theme(section, 0)[2]}">${t(a.number)}</div><h1 class="line">${t(a.line)}</h1>${a.note ? `<p class="note">${t(a.note)}</p>` : ""}`)];
  const total = a.slides.length + 1;
  return [photo(section, `1 of ${total}`, a), ...a.slides.map((x, i) => slide(section, i + 1, `${i + 2} of ${total}`, a.source, `<h1 class="gap">${t(x.title)}</h1>${(x.paragraphs || []).map((p) => `<p>${t(p)}</p>`).join("")}${x.rows?.length ? `<div class="rows">${x.rows.map((r) => `<div class="row${r.value ? "" : " one"}"><span>${t(r.label)}</span>${r.value ? `<b>${t(r.value)}</b>` : ""}</div>`).join("")}</div>` : ""}${x.highlight ? box(section, i + 1, x.highlight) : ""}`))];
}
export const artHtml = (list, sheet = false) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${CSS}</style></head><body${sheet ? ' class="sheet"' : ""}>${list.join("")}<script>${FIT}</script></body></html>`;

async function draw(env, kind, html, viewport) {
  need(env.BROWSER && env.DESK_ART, "The artwork tools are not connected.");
  const type = kind === "pdf" ? "pdf" : "jpg", key = `${await hmac(env.DESK_LINK_KEY, `art|${kind}|${html}`)}.${type}`;
  if (await env.DESK_ART.head(key)) return key;
  const options = { html, viewport, waitForSelector: { selector: "body[data-ready]", timeout: 25000 }, gotoOptions: { waitUntil: "load", timeout: 25000 }, ...(kind === "pdf" ? { pdfOptions: { width: "1080px", height: "1350px", printBackground: true, preferCSSPageSize: true } } : { screenshotOptions: { type: "jpeg", quality: 92, fullPage: true } }) };
  let r;
  for (let i = 0; i < 5; i++) {
    r = await env.BROWSER.quickAction(kind === "pdf" ? "pdf" : "screenshot", options);
    if (r.status !== 429) break;
    await r.body?.cancel(); await scheduler.wait(Math.min(Number(r.headers.get("retry-after")) || 10, 20) * 1000);
  }
  if (!r.ok) { const why = (await r.text()).slice(0, 200); throw new ToolError(/timeout|exceeded|waiting/i.test(why) ? "The artwork could not be finished. Either the photo would not load or some text is too long for its slide. Shorten the longest text, check the photo address, and try again." : `The artwork could not be made (${r.status}): ${why}`); }
  const bytes = await r.arrayBuffer();
  need(bytes.byteLength > 5000, "The artwork came back empty. Try again.");
  await env.DESK_ART.put(key, bytes, { httpMetadata: { contentType: type === "pdf" ? "application/pdf" : "image/jpeg" } });
  return key;
}

// Instagram takes a carousel as separate pictures, one for each slide, two drawn at a time.
export async function slideImages(env, section, date, a) {
  const list = slides(section, date, a), files = [];
  for (let i = 0; i < list.length; i += 2) files.push(...(await Promise.all(list.slice(i, i + 2).map((x) => draw(env, "image", artHtml([x]), { width: 1080, height: 1350 })))));
  return files;
}

// One image for a single post. For a carousel, one picture showing every slide and, for LinkedIn, the PDF to upload.
export async function makeArt(env, section, date, a, network = "linkedin") {
  const list = slides(section, date, a);
  if (a.format !== "carousel") return { file: await draw(env, "image", artHtml(list), { width: 1080, height: 1350 }) };
  const preview = await draw(env, "sheet", artHtml(list, true), { width: 1668, height: 675 });
  return network === "instagram" ? { preview } : { preview, file: await draw(env, "pdf", artHtml(list), { width: 1080, height: 1350 }) };
}

export async function serveArt(env, key, name, request) {
  if (!/^[\w-]{43}\.(jpg|pdf|mp4)$/.test(key)) return new Response("Not found", { status: 404 });
  // iPhones ask for a video in pieces and will not play it otherwise.
  const part = key.endsWith(".mp4") && /^bytes=\d*-\d*$/.test(request?.headers.get("range") || "") && request.headers.get("range") !== "bytes=-";
  const o = await env.DESK_ART.get(key, part ? { range: request.headers } : undefined);
  if (!o) return new Response("Not found", { status: 404 });
  const headers = { "Content-Type": o.httpMetadata?.contentType || "application/octet-stream", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
  if (name) headers["Content-Disposition"] = `attachment; filename="${name.replace(/[^\w-]/g, "")}.${key.split(".")[1]}"`;
  if (key.endsWith(".mp4")) headers["Accept-Ranges"] = "bytes";
  if (part && o.range) {
    const from = o.range.suffix ? Math.max(0, o.size - o.range.suffix) : o.range.offset || 0, length = o.range.suffix ? o.size - from : o.range.length ?? o.size - from;
    headers["Content-Range"] = `bytes ${from}-${from + length - 1}/${o.size}`; headers["Content-Length"] = String(length);
    return new Response(o.body, { status: 206, headers });
  }
  headers["Content-Length"] = String(o.size);
  return new Response(o.body, { headers });
}
