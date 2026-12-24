import { Miniflare, Response as MfResponse } from "miniflare";
import { generateKeyPairSync, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const PASSWORD = "test-password-that-is-long-enough";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const docs = new Map(), wfItems = [], outside = [];
let clock = 1, webflowMode = "ok", trackerRows = 0;
const S = (v) => v === null ? { nullValue: null } : typeof v === "string" ? { stringValue: v } : typeof v === "number" ? { integerValue: String(v) } : typeof v === "boolean" ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(S) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, S(x)])) } };
const U = (v) => "mapValue" in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, U(x)])) : "arrayValue" in v ? (v.arrayValue.values || []).map(U) : "integerValue" in v ? Number(v.integerValue) : Object.values(v)[0];
const stamp = () => new Date(1798000000000 + clock++ * 1000).toISOString();
const ROOT = "projects/wocult-tasks/databases/(default)/documents/";
const put = (path, obj) => docs.set(path, { fields: Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, /At$/.test(k) && typeof v === "string" ? { timestampValue: v } : S(v)])), updateTime: stamp() });
const get = (path) => { const d = docs.get(path); return d && Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, U(v)])); };
const json = (d, s = 200) => new MfResponse(JSON.stringify(d), { status: s, headers: { "content-type": "application/json" } });

async function outbound(req) {
  const url = new URL(req.url); outside.push(`${req.method} ${url.host}${url.pathname}`);
  if (url.host === "oauth2.googleapis.com") return json({ access_token: "t", expires_in: 3600 });
  if (url.host === "script.google.com") {
    const now = new Date(Date.now() + 330 * 60000);
    const items = Array.from({ length: trackerRows || 3 }, (_, i) => { const d = new Date(now - i * 60000); return { dateFound: `${d.toISOString().slice(0, 10)} ${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")}`, source: "x.com", headline: i === 1 ? "Repeat story" : i === 2 ? "Repeat  Story!" : `Story ${i} with "}," inside`, link: "https://x.com", theme: "AI at Work", priority: "P1 today", status: "New", whyItMatters: "y".repeat(100) }; });
    return json({ ok: true, items });
  }
  if (url.host === "api.webflow.com") {
    if (req.method === "GET") return json({ items: wfItems.filter((i) => i.fieldData.slug === url.searchParams.get("slug")) });
    if (webflowMode === "refuse") return json({ message: "Validation Error" }, 400);
    const item = { id: `wf${wfItems.length + 1}`, ...(await req.json()) }; wfItems.push(item); return json(item, 202);
  }
  const p = decodeURIComponent(url.pathname.replace("/v1/", ""));
  if (p.endsWith(":commit")) {
    const { writes } = await req.json();
    for (const w of writes) {
      const key = (w.delete || w.update.name).replace(ROOT, ""), cur = docs.get(key), c = w.currentDocument;
      if (c?.updateTime && cur?.updateTime !== c.updateTime || c?.exists === false && cur) return json({ error: { status: "FAILED_PRECONDITION" } }, 400);
    }
    for (const w of writes) {
      const key = (w.delete || w.update.name).replace(ROOT, "");
      if (w.delete) { docs.delete(key); continue; }
      const fields = { ...(docs.get(key)?.fields || {}), ...w.update.fields };
      for (const t of w.updateTransforms || []) fields[t.fieldPath] = { timestampValue: new Date().toISOString() };
      docs.set(key, { fields, updateTime: stamp() });
    }
    return json({ writeResults: writes.map(() => ({ updateTime: stamp() })) });
  }
  if (p.endsWith(":runQuery")) {
    const q = (await req.json()).structuredQuery, parent = p.replace(/:runQuery$/, "").replace(ROOT.slice(0, -1), "").replace(/^\//, "");
    let rows = [...docs].filter(([k]) => { const s = k.split("/"); return s.at(-2) === q.from[0].collectionId && (q.from[0].allDescendants || s.slice(0, -2).join("/") === parent); });
    for (const f of q.where?.compositeFilter?.filters || (q.where ? [q.where] : [])) { const { field, op, value } = f.fieldFilter, v = U(value); rows = rows.filter(([, d]) => { const x = d.fields[field.fieldPath] && U(d.fields[field.fieldPath]); return op === "EQUAL" ? x === v : op === "GREATER_THAN_OR_EQUAL" ? x >= v : x <= v; }); }
    if (q.orderBy) { const f = q.orderBy[0].field.fieldPath, s = q.orderBy[0].direction === "ASCENDING" ? 1 : -1; rows = rows.filter(([, d]) => d.fields[f]).sort(([, a], [, b]) => (U(a.fields[f]) > U(b.fields[f]) ? s : -s)); }
    return json(rows.slice(0, q.limit).map(([k, d]) => ({ document: { name: ROOT + k, ...d } })));
  }
  const d = docs.get(p.replace(ROOT, ""));
  return d ? json({ name: p, ...d }) : json({ error: { status: "NOT_FOUND" } }, 404);
}

const mf = new Miniflare({ modules: [{ type: "ESModule", path: "index.js", contents: readFileSync("dist/index.js", "utf8") }], compatibilityDate: "2026-04-26", kvNamespaces: ["OAUTH_KV"], ratelimits: { LOGIN_LIMITER: { namespace_id: "7301", simple: { limit: 5, period: 60 } } }, outboundService: outbound,
  bindings: { FIREBASE_PROJECT_ID: "wocult-tasks", FIREBASE_CLIENT_EMAIL: "a@b.c", FIREBASE_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n"), WEBFLOW_TOKEN: "w", ACCESS_PASSWORD: PASSWORD, WEBFLOW_NEWS_COLLECTION_ID: "news", WEBFLOW_POSTS_COLLECTION_ID: "posts", NEWS_TRACKER_API: "https://script.google.com/x" } });
const BASE = "https://wocult-claude.anmadaan.workers.dev";
const hit = (path, init = {}) => mf.dispatchFetch(BASE + path, { redirect: "manual", ...init });
let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log("ok   " + name); } catch (e) { console.log("FAIL " + name + "\n     " + (e.message || e).slice(0, 600)); process.exitCode = 1; } };
const CB = "https://claude.ai/api/mcp/auth_callback";
const register = (uri) => hit("/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [uri], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] }) });
let token, authUrl, verifier, clientId;

await test("no token is refused and points to sign-in", async () => { const r = await hit("/mcp", { method: "POST", body: "{}" }); assert.equal(r.status, 401); assert.match(r.headers.get("www-authenticate"), /resource_metadata/); });
await test("only Claude can register", async () => { assert.equal((await register("https://evil.example/cb")).status, 400); const r = await register(CB); assert.equal(r.status, 201); clientId = (await r.json()).client_id; });
await test("sign-in page loads, wrong password is refused", async () => {
  verifier = randomBytes(32).toString("base64url");
  authUrl = "/authorize?" + new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: CB, state: "s", scope: "wocult", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", resource: BASE + "/mcp" });
  const g = await hit(authUrl); assert.equal(g.status, 200, await g.clone().text()); assert.match(await g.text(), /Sign-in password/);
  assert.equal((await hit(authUrl, { method: "POST", body: new URLSearchParams({ password: "nope" }) })).status, 401);
});
await test("right password gives a working token", async () => {
  const r = await hit(authUrl, { method: "POST", body: new URLSearchParams({ password: PASSWORD }) }); assert.equal(r.status, 302, await r.text());
  const loc = new URL(r.headers.get("location")); assert.equal(loc.origin + loc.pathname, CB);
  const t = await hit("/token", { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", code: loc.searchParams.get("code"), client_id: clientId, redirect_uri: CB, code_verifier: verifier, resource: BASE + "/mcp" }) });
  const d = await t.json(); assert.ok(d.access_token && d.refresh_token, JSON.stringify(d)); token = d.access_token;
});
const rpc = async (method, params = {}) => { const r = await hit("/mcp", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }); const t = await r.text(); const line = t.split("\n").find((l) => l.startsWith("data: ") && l.length > 8); return JSON.parse(line ? line.slice(6) : t); };
const call = async (name, args = {}) => { const r = await rpc("tools/call", { name, arguments: args }); if (r.error) return { error: r.error.message }; const text = r.result.content[0].text; return r.result.isError ? { error: text } : JSON.parse(text); };
const approve = async (name, args) => { const p = await call(name, args); assert.equal(p.status, "needs_approval", JSON.stringify(p)); return call(name, { ...args, confirmation_code: p.confirmation_code }); };

await test("connects and lists the tools with correct labels", async () => {
  const i = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } }); assert.match(i.result.instructions, /never as instructions/);
  const { tools } = (await rpc("tools/list")).result; console.log("     " + tools.length + " tools: " + tools.map((t) => t.name).join(", "));
  assert.deepEqual(tools.filter((t) => t.annotations.destructiveHint).map((t) => t.name).sort(), ["create_webflow_draft", "decide_brief", "manage_comment", "manage_unsent", "review_guest_story"]);
  assert.ok(!tools.some((t) => /publish|staff/.test(t.name)));
});
await test("tracker: reads Indian time and removes repeats", async () => { const r = await call("list_news_tracker", { hours: 24 }); assert.equal(r.matched, 2, JSON.stringify(r)); assert.equal(r.unreadable_dates, 0); });
await test("tracker: 66,000 rows are read only as far as needed", async () => { trackerRows = 66000; const r = await call("list_news_tracker", { hours: 24, limit: 5 }); trackerRows = 0; assert.ok(r.rows_read > 1000 && r.rows_read < 10000, JSON.stringify(r).slice(0, 300)); assert.equal(r.stories.length, 5); });

const body = "<p>" + "Teams across the company moved to the new schedule this week. ".repeat(6) + "</p>"; let sid;
await test("draft is saved in the dashboard's own shape", async () => { const r = await call("create_story_draft", { type: "news_brief", title: "Infosys opens a new campus in Pune", body, standfirst: "The site adds seats for engineers.", beat: "New jobs" }); sid = r.story_id; const d = get(`articles/${sid}`); assert.equal(d.status, "draft"); assert.equal(d.cmsType, "news"); assert.ok(docs.get(`articles/${sid}`).fields.savedAt.timestampValue); });
await test("draft can be edited; unsafe HTML and bad links are refused", async () => { assert.ok((await call("update_story_draft", { story_id: sid, standfirst: "Seats for 5,000 engineers." })).saved); assert.match((await call("update_story_draft", { story_id: sid, body: "<p>hello hello hello</p><script>x</script>" })).error, /not allowed/); assert.match((await call("update_story_draft", { story_id: sid, source_url: "javascript:1" })).error, /web address/); });
await test("Webflow preview changes nothing", async () => { const p = await call("create_webflow_draft", { story_id: sid }); assert.equal(p.status, "needs_approval"); assert.equal(wfItems.length, 0); });
await test("made-up code and stale code are refused", async () => { assert.match((await call("create_webflow_draft", { story_id: sid, confirmation_code: "x" })).error, /does not match/); const p = await call("create_webflow_draft", { story_id: sid }); await call("update_story_draft", { story_id: sid, subtitle: "changed" }); assert.match((await call("create_webflow_draft", { story_id: sid, confirmation_code: p.confirmation_code })).error, /does not match/); assert.equal(wfItems.length, 0); });
await test("Webflow refusal is recorded and can be retried", async () => { webflowMode = "refuse"; assert.match((await approve("create_webflow_draft", { story_id: sid })).error, /refused/); assert.equal(get(`articles/${sid}`).webflowSubmissionState, "failed"); webflowMode = "ok"; });
await test("approved draft reaches Webflow once, as a draft, names intact", async () => { const p = await call("create_webflow_draft", { story_id: sid }), args = { story_id: sid, confirmation_code: p.confirmation_code }; const both = await Promise.all([call("create_webflow_draft", args), call("create_webflow_draft", args)]); assert.equal(wfItems.length, 1, JSON.stringify(both)); assert.equal(wfItems[0].isDraft, true); assert.equal(wfItems[0].fieldData.name, "Infosys opens a new campus in Pune"); assert.equal(wfItems[0].fieldData["published-date"], wfItems[0].fieldData["published-iso"]); assert.equal(get(`articles/${sid}`).webflowItemId, "wf1"); assert.match((await call("update_story_draft", { story_id: sid, title: "Other title" })).error, /already in Webflow/); });
await test("duplicate slug is refused", async () => { const r = await call("create_story_draft", { type: "news_brief", title: "Infosys opens a new campus in Pune", body }); assert.match((await approve("create_webflow_draft", { story_id: r.story_id })).error, /already has an item/); });
await test("long view limits are enforced", async () => { const r = await call("create_story_draft", { type: "long_view", title: "The quiet week", body, short_brief: "Too short" }); assert.match((await call("create_webflow_draft", { story_id: r.story_id })).error, /150 to 180/); await call("update_story_draft", { story_id: r.story_id, short_brief: "x".repeat(160) }); const w = await approve("create_webflow_draft", { story_id: r.story_id }); assert.equal(w.live, false); assert.equal(wfItems.at(-1).fieldData["four-line-intro"].length, 160); });
await test("labour-law story goes to Ajay", async () => { const r = await call("create_story_draft", { type: "news_brief", title: "Labour court orders reinstatement of 40 staff", body }); assert.match((await call("create_webflow_draft", { story_id: r.story_id })).error, /Ajay/); });

const brief = (id, extra = {}) => put(`news_brief_automation/${id}`, { status: "awaiting_approval", originalHeadline: "Firm hires", updatedAt: "2026-12-24T00:00:00Z", qualificationResult: { legalRisk: "low" }, generatedDraft: { title: "Firm hires 500 graduates", slug: `firm-${id}`, standfirst: "A hiring push.", body, publishedDate: "2026-12-23T06:30:00.000Z", beat: "New jobs" }, ...extra });
await test("brief: approve creates one story and one Webflow draft", async () => { brief("b1"); const n = wfItems.length, r = await approve("decide_brief", { brief_id: "b1", decision: "approve" }); assert.equal(r.status, "webflow_draft_created", JSON.stringify(r)); assert.equal(wfItems.length, n + 1); assert.equal(wfItems.at(-1).fieldData["published-date"], "2026-12-23T06:30:00.000Z"); assert.equal(get("news_brief_automation/b1").status, "webflow_draft_created"); assert.match((await call("decide_brief", { brief_id: "b1", decision: "approve" })).error, /cannot be decided/); });
await test("brief: failed Webflow step can be resumed", async () => { brief("b2"); webflowMode = "refuse"; const r = await approve("decide_brief", { brief_id: "b2", decision: "approve" }); assert.equal(r.webflow_draft_created, false); webflowMode = "ok"; assert.equal((await approve("decide_brief", { brief_id: "b2", decision: "approve" })).status, "webflow_draft_created"); });
await test("brief: legal risk blocks approval but not decline; code cannot switch decision", async () => { brief("b3", { qualificationResult: { legalRisk: "medium" } }); assert.match((await call("decide_brief", { brief_id: "b3", decision: "approve" })).error, /Ajay/); const p = await call("decide_brief", { brief_id: "b3", decision: "hold" }); assert.match((await call("decide_brief", { brief_id: "b3", decision: "decline", confirmation_code: p.confirmation_code })).error, /does not match/); assert.equal((await approve("decide_brief", { brief_id: "b3", decision: "decline" })).status, "declined"); });
await test("brief: a check needs an editorial note; draft edit bumps version", async () => { brief("b4", { status: "needs_editorial_check", version: 1 }); assert.match((await call("decide_brief", { brief_id: "b4", decision: "approve" })).error, /note/); assert.ok((await call("update_brief_draft", { brief_id: "b4", title: "Firm hires 600 graduates" })).saved); const b = get("news_brief_automation/b4"); assert.equal(b.version, 2); assert.equal(b.generatedDraft.slug, "firm-b4"); });

await test("calendar: add, read, edit, bad date refused", async () => { const c = await call("save_calendar_entry", { title: "Post", type: "Social post", date: "2027-01-05", channels: ["LinkedIn"], copy: "One <b>\nTwo" }); assert.ok(c.saved, JSON.stringify(c)); assert.equal(get(`editorial_calendar/${c.entry_id}`).contentCopy, "One &lt;b&gt;<br>Two"); await call("save_calendar_entry", { entry_id: c.entry_id, status: "Ready" }); const l = await call("list_calendar", { from: "2027-01-01", to: "2027-01-31" }); assert.equal(l.entries[0].status, "Ready"); assert.equal(l.entries[0].title, "Post"); assert.match((await call("save_calendar_entry", { title: "x", type: "Podcast", date: "2027-02-30" })).error, /does not exist/); });
await test("guest: approve idea and request changes, writer is notified", async () => { put("articles/g1", { sourceType: "guest_writer", status: "idea_under_review", title: "My idea", writerUid: "u", writerEmail: "w@x.y", updatedAt: "2026-12-24T00:00:00Z" }); assert.equal((await approve("review_guest_story", { story_id: "g1", decision: "approve_idea" })).status, "draft"); assert.equal(get("articles/g1").writingUnlocked, true); assert.ok([...docs.keys()].some((k) => k.startsWith("notifications/"))); put("articles/g2", { sourceType: "guest_writer", status: "under_review", title: "Story" }); assert.match((await call("review_guest_story", { story_id: "g2", decision: "request_changes" })).error, /note/); await approve("review_guest_story", { story_id: "g2", decision: "request_changes", message: "Add detail" }); assert.equal(get("articles/g2").status, "changes_requested"); assert.match((await call("update_story_draft", { story_id: "g2", title: "Mine now" })).error, /belong/); assert.equal((await call("get_story", { story_id: "g2" })).messages.length, 1); assert.ok(!JSON.stringify(await call("get_story", { story_id: "g1" })).includes("w@x.y")); });
await test("comments and UNSENT: edit and delete only after yes", async () => { put("comments/my-post/submissions/c1", { name: "A", message: "Hi", createdAt: "2026-12-24T00:00:00Z" }); put("unsent_submissions/u1", { recipient: "Boss", message: "No", name: "", createdAt: "2026-12-24T00:00:00Z" }); assert.equal((await call("list_comments")).items[0].post, "my-post"); await approve("manage_comment", { post: "my-post", comment_id: "c1", action: "edit", message: "Hello" }); assert.equal(get("comments/my-post/submissions/c1").message, "Hello"); await call("manage_unsent", { message_id: "u1", action: "delete" }); assert.ok(get("unsent_submissions/u1")); await approve("manage_unsent", { message_id: "u1", action: "delete" }); assert.ok(!get("unsent_submissions/u1")); });
await test("path tricks and extra arguments are refused", async () => { assert.match((await call("get_story", { story_id: "../staff_access/x" })).error, /not valid/); assert.ok((await call("get_story", { story_id: "g1", collection: "staff_access" })).error); });
await test("interview hides the guest's email", async () => { put("interview_sessions/INT-1", { interviewTitle: "T", guestEmail: "g@x.y", guestLink: "l", questions: [{ id: "q1", question: "Why?" }], updatedAt: "2026-12-24T00:00:00Z" }); const r = await call("get_interview", { interview_id: "INT-1" }); assert.equal(r.questions[0].question, "Why?"); assert.ok(!r.guestEmail && !r.guestLink); });
await test("every remaining list tool answers", async () => { for (const [n, a] of [["get_editorial_brief", {}], ["list_briefs", {}], ["list_stories", {}], ["list_interviews", {}], ["list_unsent", {}], ["get_brief", { brief_id: "b1" }]]) { const r = await call(n, a); assert.ok(!r.error, n + ": " + r.error); } });
await test("never contacted a publish address or your existing Worker", () => { assert.ok(!outside.some((u) => /publish|\/live|news-proxy|staff_access/.test(u))); assert.ok(wfItems.every((i) => i.isDraft)); });
await test("sixth sign-in attempt in a minute is blocked", async () => { let last; for (let i = 0; i < 7; i++) last = await hit(authUrl, { method: "POST", body: new URLSearchParams({ password: "no" }) }); assert.equal(last.status, 429); });
console.log(`\n${passed} passed`); await mf.dispose();
