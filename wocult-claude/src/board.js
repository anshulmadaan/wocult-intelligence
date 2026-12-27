// The Desk screen in Wocult Intelligence (Anshul, 27 December 2026): where every desk story stands.
// It only shows stories and opens their windows. Publishing still needs the 6-digit code on the draft page.
import { firestore } from "./firestore.js";
import { PEOPLE, BASE, desk, windowLink } from "./desk.js";

const APP = "https://intelligence.wocult.com";
const KEYS = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
// The addresses each editor signs in with. A story window acts in its editor's name, so nobody else is given a link to one.
const SIGN_INS = { "ash@wocult.com": "ash", "anmadaan@gmail.com": "ash", "divya@wocult.com": "divya", "divya.madaan@gmail.com": "divya" };

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
let kept = { until: 0, keys: [] };
async function googleKey(kid) {
  if (kept.until < Date.now() || !kept.keys.some((k) => k.kid === kid)) {
    // A made-up key name cannot make us ask Google more than once a minute.
    if (kept.asked > Date.now() - 60000) return null;
    kept.asked = Date.now();
    const r = await fetch(KEYS); if (!r.ok) throw new Error("Google's sign-in keys did not load");
    kept = { until: Date.now() + 3600000, asked: kept.asked, keys: (await r.json()).keys };
  }
  return kept.keys.find((k) => k.kid === kid);
}
// The verified address inside a Wocult Intelligence sign-in, or null.
async function signedIn(token, project) {
  const [head, body, sig, extra] = String(token || "").split(".");
  if (!sig || extra) return null;
  let h, c, given;
  try { [h, c] = [head, body].map((p) => JSON.parse(new TextDecoder().decode(bytes(p)))); given = bytes(sig); } catch { return null; }
  if (h?.alg !== "RS256" || !h.kid) return null;
  const jwk = await googleKey(h.kid); if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, given, new TextEncoder().encode(`${head}.${body}`)))) return null;
  const at = Date.now() / 1000;
  if (c.aud !== project || c.iss !== `https://securetoken.google.com/${project}` || !(c.exp > at) || !(c.iat <= at + 300) || !c.sub || c.email_verified !== true) return null;
  return String(c.email || "").toLowerCase() || null;
}

const WORK = { draft_requested: "Writing the draft", work_requested: "Reworking the idea", changes_requested: "Making the changes", publishing: "Going live" };
export async function boardData(env, who) {
  const d = desk(env); await d.setup();
  const { results } = await d.q(`SELECT s.id, s.section, s.title, s.status, s.version, s.created_at, s.updated_at, s.chosen_by, s.chosen_at, s.live_url, s.published_at, l.status AS linkedin, i.status AS instagram, h.value AS hold,
    (SELECT max(at) FROM events e WHERE e.story_id = s.id AND e.type = 'draft_sent') AS drafted,
    (SELECT max(at) FROM events e WHERE e.story_id = s.id AND e.type = 'comment') AS changed
    FROM stories s LEFT JOIN social l ON l.story_id = s.id LEFT JOIN instagram i ON i.story_id = s.id LEFT JOIN meta h ON h.key = 'hold:' || s.id WHERE s.status != 'passed' ORDER BY s.id DESC`).all();
  const name = (k) => PEOPLE[k]?.name || "", out = { needs: [], hold: [], writing: [], published: [], ideas: [] };
  for (const s of results) {
    const row = { id: s.id, section: s.section, title: s.title, ...(who && { open: BASE + await windowLink(d, s.id, who) }) }, hold = s.hold && JSON.parse(s.hold);
    if (s.status === "published") out.published.push({ ...row, at: s.published_at, live: s.live_url, linkedin: s.linkedin || "", instagram: s.instagram || "" });
    else if (WORK[s.status]) out.writing.push({ ...row, doing: WORK[s.status], by: s.status === "changes_requested" ? "" : name(s.chosen_by), at: (s.status === "changes_requested" ? s.changed : s.status === "publishing" ? s.updated_at : s.chosen_at) || s.updated_at });
    else if (hold) out.hold.push({ ...row, company: hold.company, by: name(hold.who), at: hold.at });
    else if (s.status === "pitched") out.ideas.push({ ...row, at: s.created_at });
    else out.needs.push({ ...row, version: s.version, at: s.drafted || s.updated_at });
  }
  const late = (a, b) => (a.at < b.at ? 1 : -1);
  for (const k of ["needs", "published", "ideas"]) out[k].sort(late);
  for (const k of ["hold", "writing"]) out[k].sort((a, b) => late(b, a));
  return { can_open: !!who, ...out };
}

export async function board(request, env) {
  const headers = { "Access-Control-Allow-Origin": APP, Vary: "Origin", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET", "Access-Control-Allow-Headers": "Authorization", "Access-Control-Max-Age": "3600" } });
  const say = (data, status = 200) => Response.json(data, { status, headers });
  if (request.method !== "GET") return say({ error: "Not allowed" }, 405);
  try {
    const email = await signedIn((request.headers.get("Authorization") || "").replace(/^Bearer /, ""), env.FIREBASE_PROJECT_ID);
    if (!email) return say({ error: "Please sign in again." }, 401);
    const staff = await firestore(env).get("staff_access", email);
    if (staff?.status !== "active" || !["admin", "staff"].includes(staff.role)) return say({ error: "This screen is for Wocult staff." }, 403);
    return say(await boardData(env, Object.hasOwn(SIGN_INS, email) ? SIGN_INS[email] : null));
  } catch (e) { console.error("board", e?.message); return say({ error: "The desk could not be read." }, 500); }
}
