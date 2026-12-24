export class ToolError extends Error {}
export const need = (ok, message) => { if (!ok) throw new ToolError(message); };

const enc = new TextEncoder();
export const b64url = (input) => {
  const bytes = typeof input === "string" ? enc.encode(input) : new Uint8Array(input);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}
export async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest("SHA-256", enc.encode(String(v)))));
  const p = new Uint8Array(x), q = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < p.length; i++) diff |= p[i] ^ q[i];
  return diff === 0;
}
export const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const stripHtml = (v) => String(v ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
export const words = (v) => (stripHtml(v) ? stripHtml(v).split(" ").length : 0);
export const slugOk = (v) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(v || ""));
export const makeSlug = (v) => String(v || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
export const httpUrl = (v) => { try { return ["http:", "https:"].includes(new URL(v).protocol); } catch { return false; } };

export function safeBody(html) {
  need(!/<\s*(script|iframe|object|embed|style|link|meta|form)\b|\son[a-z]+\s*=|javascript:/i.test(html), "The body contains code that is not allowed (scripts, embeds or event handlers).");
  return html;
}

// A date with no zone in the tracker sheet is Indian time.
export function trackerTime(value) {
  const raw = String(value || "").trim();
  let m = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  let p = m && [m[1], m[2], m[3], m[4], m[5], m[6]];
  if (!p) {
    m = raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    p = m && [m[3], m[2], m[1], m[4], m[5], m[6]];
  }
  if (p) return Date.UTC(+p[0], +p[1] - 1, +p[2], +(p[3] || 0), +(p[4] || 0), +(p[5] || 0)) - 330 * 60000;
  return Date.parse(raw);
}

const LEGAL_HEADLINE = /labou?r (law|code|court|tribunal|commissioner)|industrial (disputes|relations code)|tribunal|high court|supreme court|\bPOSH\b|sexual harassment|wrongful (termination|dismissal)|lawsuit|litigation|\bsu(es|ed|ing)\b|gratuity|maternity benefit|code on (wages|social security)|shops and establishments|standing orders|\bcounsel\b|\badvocates?\b|employment law|legally yours|\bact,? (19|20)\d\d\b/i;
const LEGAL_BODY = /labou?r (law|code|court)|industrial disputes|POSH act|wrongful (termination|dismissal)|employment law|code on (wages|social security)|payment of (gratuity|wages|bonus)|\bact,? (19|20)\d\d\b/i;
export function legalCheck({ headlines = [], body = "", legalRisk = "" }) {
  const hit = headlines.join(" . ").match(LEGAL_HEADLINE);
  if (hit) return { blocked: true, reason: `the headline or intro touches on law ("${hit[0]}")` };
  if (/^(high|medium)$/i.test(legalRisk)) return { blocked: true, reason: `the assessment gave it ${legalRisk.toLowerCase()} legal risk` };
  const inBody = stripHtml(body).match(LEGAL_BODY);
  return { blocked: false, warning: inBody ? `The body mentions "${inBody[0]}". Any labour-law claim needs Ajay's review before publication.` : "" };
}
