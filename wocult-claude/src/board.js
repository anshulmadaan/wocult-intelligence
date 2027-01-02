// The Desk screen in Wocult Intelligence (Anshul, 27 December 2026): where every desk story stands.
// It shows stories, opens their windows, and can drop a draft or bring it back. Publishing still needs the 6-digit code on the draft page.
import { firestore } from "./firestore.js";
import { PEOPLE, SECTIONS, BASE, SCANS, desk, outboxEmail, windowLink } from "./desk.js";
import { todayData, askFollowUp, skip, complete } from "./today.js";
import { growthAction, growthData } from "./growth.js";
import { talkAction, talksData } from "./talks.js";
import { upperAction, upperData } from "./upper.js";
import { GUIDES, guide } from "./guide.js";
import { giveIdea } from "./own.js";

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
  const { results } = await d.q(`SELECT s.id, s.section, s.title, s.status, s.version, s.created_at, s.updated_at, s.chosen_by, s.chosen_at, s.live_url, s.published_at, l.status AS linkedin, i.status AS instagram, r.status AS reel, h.value AS hold, x.value AS dropped,
    (SELECT max(at) FROM events e WHERE e.story_id = s.id AND e.type = 'draft_sent') AS drafted, (SELECT who FROM editor_ideas o WHERE o.story_id = s.id) AS given,
    (SELECT max(at) FROM events e WHERE e.story_id = s.id AND e.type = 'comment') AS changed,
    (SELECT group_concat(c.net || '=' || c.at) FROM schedule c WHERE c.story_id = s.id AND c.state IN ('waiting','going')) AS planned,
    (SELECT group_concat(m.key) FROM meta m WHERE m.key IN ('skip:linkedin:' || s.id, 'skip:instagram:' || s.id)) AS off,
    (SELECT group_concat(m.key) FROM meta m WHERE m.key IN ('later:' || s.id || ':ash', 'later:' || s.id || ':divya')) AS later
    FROM stories s LEFT JOIN social l ON l.story_id = s.id LEFT JOIN instagram i ON i.story_id = s.id LEFT JOIN reels r ON r.story_id = s.id LEFT JOIN meta h ON h.key = 'hold:' || s.id LEFT JOIN meta x ON x.key = 'dropped:' || s.id WHERE s.status != 'passed' OR x.value IS NOT NULL ORDER BY s.id DESC`).all();
  const name = (k) => PEOPLE[k]?.name || "", out = { needs: [], hold: [], writing: [], published: [], ideas: [], dropped: [] };
  for (const s of results) {
    const row = { id: s.id, section: s.section, title: s.title, ...(s.given && { given: name(s.given) }), ...(who && { open: BASE + await windowLink(d, s.id, who) }), ...(s.planned && { planned: Object.fromEntries(s.planned.split(",").map((x) => x.split("="))) }) }, hold = s.hold && JSON.parse(s.hold), social = { linkedin: s.linkedin || "", instagram: s.instagram || "", ...(s.reel && { reel: s.reel }), ...(s.off && { off: s.off.split(",").map((k) => k.split(":")[1]) }) };
    if (s.status === "passed") { const x = JSON.parse(s.dropped); out.dropped.push({ ...row, version: s.version, by: name(x.who), at: x.at }); }
    else if (s.status === "published") out.published.push({ ...row, at: s.published_at, live: s.live_url, ...social });
    else if (WORK[s.status]) out.writing.push({ ...row, doing: s.given && s.status === "work_requested" ? "Checking the idea" : WORK[s.status], by: s.status === "changes_requested" ? "" : name(s.chosen_by), at: (s.status === "changes_requested" ? s.changed : s.status === "publishing" ? s.updated_at : s.chosen_at) || s.updated_at });
    else if (hold) out.hold.push({ ...row, version: s.version, company: hold.company, by: name(hold.who), at: hold.at });
    else if (s.status === "pitched") out.ideas.push({ ...row, at: s.created_at, ...(s.later && { later: s.later.split(",").map((k) => name(k.split(":")[2])).sort().join(" and ") }) });
    else out.needs.push({ ...row, version: s.version, at: s.drafted || s.updated_at, ...social });
  }
  const late = (a, b) => (a.at < b.at ? 1 : -1);
  for (const k of ["needs", "published", "ideas", "dropped"]) out[k].sort(late);
  for (const k of ["hold", "writing"]) out[k].sort((a, b) => late(b, a));
  return { can_open: !!who, ...out };
}

export async function board(request, env) {
  const headers = { "Access-Control-Allow-Origin": APP, Vary: "Origin", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Authorization", "Access-Control-Max-Age": "3600" } });
  const say = (data, status = 200) => Response.json(data, { status, headers });
  if (!["GET", "POST"].includes(request.method)) return say({ error: "Not allowed" }, 405);
  try {
    const email = await signedIn((request.headers.get("Authorization") || "").replace(/^Bearer /, ""), env.FIREBASE_PROJECT_ID);
    if (!email) return say({ error: "Please sign in again." }, 401);
    const staff = await firestore(env).get("staff_access", email);
    if (staff?.status !== "active" || !["admin", "staff"].includes(staff.role)) return say({ error: "This screen is for Wocult staff." }, 403);
    const page = new URL(request.url).searchParams.get("guide");
    if (request.method === "GET" && page) return GUIDES.includes(page) ? say(await guide(env.DESK_DB, page)) : say({ error: "There is no such page." }, 404);
    const who = Object.hasOwn(SIGN_INS, email) ? SIGN_INS[email] : null;
    // Today adds the week's numbers to the same stories.
    const wide = async () => ({ ...(await boardData(env, who)), today: await todayData(desk(env), SCANS, who) });
    const view = new URL(request.url).searchParams.get("view"), grow = async () => { const d = desk(env); await d.setup(); return { can_open: !!who, growth: await growthData(d, who) }; };
    if (request.method === "GET" && view === "growth") return say(await grow());
    const talk = async () => { const d = desk(env); await d.setup(); return { can_open: !!who, talks: await talksData(d, who) }; }, upper = async (pool) => { const d = desk(env); await d.setup(); return { can_open: !!who, upper: await upperData(d, who, pool) }; };
    const timed = async () => { const d = desk(env); await d.setup(); return { can_open: !!who, schedule: await d.plans.board(who) }; };
    if (request.method === "GET" && view === "schedule") return say(await timed());
    if (request.method === "GET" && view === "talks") return say(await talk());
    if (request.method === "GET" && view === "upper") return say(await upper(true));
    const answer = () => (new URL(request.url).searchParams.get("view") === "today" ? wide() : boardData(env, who));
    if (request.method === "POST") {
      if (!who) return say({ error: "Only Anshul and Divya can do this." }, 403);
      const form = await request.formData().catch(() => null);
      if (form && view === "schedule" && form.get("do") === "off") { const d = desk(env); await d.setup(); const net = form.get("net") === "reel" ? "instagram" : String(form.get("net")), ok = ["linkedin", "instagram"].includes(net) && await skip(d, who, net, String(form.get("id") || "")); return say({ ...(!ok && { error: "This has already gone out or was changed, so nothing was dropped." }), ...(await timed()) }, ok ? 200 : 409); }
      // Only cancelling is done here. Setting a time needs the code, which is given on the story's own page.
      if (form && view === "schedule") { const ok = form.get("do") === "cancel" && await desk(env).plans.cancel(Number(form.get("id")), String(form.get("net")), who); return say({ ...(!ok && { error: "This has already gone out or was changed, so nothing was cancelled." }), ...(await timed()) }, ok ? 200 : 409); }
      if (form && view === "talks") {
        const d = desk(env); await d.setup();
        const error = await talkAction(d, who, form, (batch, rows) => d.mail(`Ready to send: invitation to ${rows[0].firm}`, (w) => outboxEmail(d, batch, rows, `${PEOPLE[who].name} asked for this on the Conversations page.`, w)));
        return say({ ...(error && { error }), ...(await talk()) }, error ? 409 : 200);
      }
      if (form && view === "upper") {
        const d = desk(env); await d.setup(); const error = await upperAction(env, d, who, form, PEOPLE[who].email);
        return say({ ...(error && { error }), ...(await upper(false)) }, error ? 409 : 200);
      }
      if (form && view === "growth") {
        const d = desk(env); await d.setup();
        const error = await growthAction(d, who, form, (batch, rows) => d.mail(`Ready to send: email to ${rows[0].firm}`, (w) => outboxEmail(d, batch, rows, `${PEOPLE[who].name} asked for this on the Growth page.`, w)));
        return say({ ...(error && { error }), ...(await grow()) }, error ? 409 : 200);
      }
      if (form?.get("action") === "followup") { const ok = await askFollowUp(desk(env), who, String(form.get("path") || "")); return say({ ...(!ok && { error: "A follow-up to this story has already been asked for." }), ...(await wide()) }, ok ? 200 : 409); }
      if (["complete", "reopen"].includes(form?.get("action"))) { const ok = await complete(desk(env), who, String(form.get("kind") || ""), String(form.get("id") || ""), form.get("action") === "reopen"); return say({ ...(!ok && { error: "This has moved on, so nothing was changed." }), ...(await wide()) }, ok ? 200 : 409); }
      if (["skip", "unskip"].includes(form?.get("action"))) { const ok = await skip(desk(env), who, String(form.get("kind") || ""), String(form.get("id") || ""), form.get("action") === "unskip"); return say({ ...(!ok && { error: "This has moved on, so nothing was changed." }), ...(await wide()) }, ok ? 200 : 409); }
      if (form?.get("action") === "idea") { const d = desk(env); await d.setup(); const error = await giveIdea(d, who, form, { PEOPLE, SECTIONS }); return say({ ...(error && { error }), ...(await answer()) }, error ? 409 : 200); }
      const [id, version] = ["id", "version"].map((k) => Number(form?.get(k))), act = { drop: "drop", back: "bringBack" }[form?.get("action")];
      if (!act || !Number.isInteger(id) || !Number.isInteger(version)) return say({ error: "That did not work." }, 400);
      if (!(await desk(env)[act](id, version, who))) return say({ error: "This story has moved on, so nothing was changed.", ...(await answer()) }, 409);
    }
    return say(await answer());
  } catch (e) { console.error("board", e?.message); return say({ error: "The desk could not be read." }, 500); }
}
