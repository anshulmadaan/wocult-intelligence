import { Miniflare, Response as MfResponse } from "miniflare";
import { generateKeyPairSync, createHash, createHmac, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const PASSWORD = "test-password-that-is-long-enough";
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const docs = new Map(), wfItems = [], outside = [];
let mailWorks = true; const buffer = { posts: [], uploads: [], state: "sending", channels: [{ id: "c0", name: "anshul", displayName: "Anshul", service: "linkedin", type: "profile" }, { id: "c1", name: "wocult", displayName: "Wocult", service: "linkedin", type: "page", isDisconnected: false }], refuse: null }, drawn = [], sent = [], fires = [], deskItems = new Map(); let inbox = { ok: true, messages: [] }, publishWorks = true;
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
  if (url.host === "mail.test") {
    if (url.pathname === "/send") { const m = await req.json(); if (!mailWorks) return json({ ok: false, error: "busy" }); sent.push(m); return json({ ok: true }); }
    if (url.pathname === "/inbox") return json(inbox);
    return json({ ok: true, can_send: true, can_read: true });
  }
  if (url.host === "uploads.buffer.com") { const b = await req.json(); buffer.uploads.push(b); return json({ id: /\.pdf$/.test(b.url) ? "as1" : `img:${b.metadata.filename}`, status: "ready" }); }
  if (url.host === "api.buffer.com") {
    const { query, variables: v } = await req.json(); assert.equal(req.headers.get("authorization"), "Bearer buf");
    if (/createPost/.test(query)) { if (buffer.refuse === "crash") return json({}, 500); if (buffer.refuse) return json({ data: { createPost: { __typename: "InvalidInputError", message: buffer.refuse } } }); buffer.posts.push(v.input); return json({ data: { createPost: { __typename: "PostActionSuccess", post: { id: "p1" } } } }); }
    if (/channels/.test(query)) return json({ data: { channels: buffer.channels } });
    if (/post\(/.test(query)) return json({ data: { post: { status: buffer.state, externalLink: "https://www.linkedin.com/feed/update/1", error: null } } });
    return json({ data: { account: { organizations: [{ id: "o1" }] } } });
  }
  if (url.host === "browser.test") { const b = await req.json(); drawn.push(b); return new MfResponse(new Uint8Array(6000), { headers: { "content-type": "image/jpeg" } }); }
  if (url.host === "img.test") return url.pathname.startsWith("/big") ? new MfResponse(new Uint8Array(200 * 1024), { headers: { "content-type": "image/jpeg" } }) : url.pathname.startsWith("/page") ? new MfResponse("<html>", { headers: { "content-type": "text/html" } }) : new MfResponse(new Uint8Array(1000), { headers: { "content-type": "image/jpeg" } });
  if (url.host === "api.anthropic.com") { fires.push({ body: await req.json(), beta: req.headers.get("anthropic-beta") }); return json({}, 200); }
  if (url.host === "api.webflow.com" && deskItems.size) {
    const id = url.pathname.split("/")[5];
    if (id === "publish") { const { itemIds } = await req.json(); for (const i of itemIds) deskItems.get(i).lastPublished = "now"; return json({ publishedItemIds: publishWorks ? itemIds : [] }, 202); }
    if (deskItems.has(id)) { const i = deskItems.get(id); if (req.method === "PATCH") { const b = await req.json(); i.isDraft = b.isDraft; Object.assign(i.fieldData, b.fieldData); } return json(i); }
    if (id === "live") return json({ items: [...deskItems.values()].filter((i) => i.lastPublished && i.posts) });
    if (req.method === "GET" && !url.searchParams.get("slug")) return json({ items: [] });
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

const CODE = "735194";
const PICS = [1, 2, 3].map((n) => ({ url: `https://img.test/${n}.jpg`, alt: `Option number ${n}`, credit: `Photo by Person ${n} on Unsplash`, source_url: `https://unsplash.com/photos/${n}` }));
const mailStub = `import { WorkerEntrypoint } from "cloudflare:workers";
const go = async (p, b) => (await fetch("https://mail.test/" + p, { method: "POST", body: JSON.stringify(b ?? {}) })).json();
export class DeskMail extends WorkerEntrypoint { send(m) { return go("send", m); } inbox(s) { return go("inbox", s); } status() { return go("status"); } }
export class Browser extends WorkerEntrypoint { quickAction(kind, o) { return fetch("https://browser.test/", { method: "POST", body: JSON.stringify({ kind, ...o }) }); } }
export default { fetch: () => new Response("x") };`;
const mf = new Miniflare({ workers: [{ name: "wocult-claude", d1Databases: { DESK_DB: "desk" }, r2Buckets: ["DESK_ART"], serviceBindings: { DESK_MAIL: { name: "mail", entrypoint: "DeskMail" }, BROWSER: { name: "mail", entrypoint: "Browser" } }, modules: [{ type: "ESModule", path: "index.js", contents: readFileSync("dist/index.js", "utf8") }], compatibilityDate: "2026-04-26", kvNamespaces: ["OAUTH_KV"], ratelimits: { LOGIN_LIMITER: { namespace_id: "7301", simple: { limit: 5, period: 60 } } }, outboundService: outbound,
  bindings: { FIREBASE_PROJECT_ID: "wocult-tasks", FIREBASE_CLIENT_EMAIL: "a@b.c", FIREBASE_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n"), WEBFLOW_TOKEN: "w", ACCESS_PASSWORD: PASSWORD, WEBFLOW_NEWS_COLLECTION_ID: "news", WEBFLOW_POSTS_COLLECTION_ID: "posts", NEWS_TRACKER_API: "https://script.google.com/x", DESK_LINK_KEY: "k".repeat(40), DESK_CODE: CODE, DESK_FIRE_URL: "https://api.anthropic.com/v1/claude_code/routines/trig_1/fire", DESK_FIRE_TOKEN: "tok", DESK_READ_REPLIES: "on", BUFFER_API_KEY: "buf", BUFFER_FIRST_COMMENT: "on" } },
  { name: "mail", compatibilityDate: "2026-04-26", modules: [{ type: "ESModule", path: "m.js", contents: mailStub }], outboundService: outbound }] });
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
// The editorial desk
const links = (html, part) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((u) => u.includes(part)).map((u) => new URL(u).pathname);
const post = (path, fields = {}) => hit(path, { method: "POST", body: new URLSearchParams(fields) });
const tick = async () => { const w = await mf.getWorker("wocult-claude"); await w.scheduled({ cron: "* * * * *" }); };
const ITEM = "a".repeat(24), ITEM2 = "b".repeat(24);
let lastName = "A headline for the first test";
const HEADS = () => [lastName, "A second headline to choose from", "A third headline to choose from"];
const wfDraft = (id, name = "US rule may cut a tax refund") => (lastName = name) && deskItems.set(id, { id, isDraft: true, lastPublished: null, fieldData: { name, slug: "us-rule", standfirst: "What it means for families.", body: "<p>Body text here.</p>", "news-image": { fileId: "f", url: "https://cdn.x/i.jpg", alt: "A form" }, "published-date": "2026-01-01T00:00:00.000Z" } });
const pitch = (o = {}) => ({ section: "News brief", kind: "brief", title: "US rule may cut a tax refund", angle: "A new rule changes who can receive part of four tax credits next year.", source_name: "Federal Register", source_url: "https://example.org/rule", story_time: "23 Dec, 8 pm", coverage: [], ...o });
const reply = (story, version, text, o = {}) => { inbox = { ok: true, last: new Date().toISOString(), complete: true, messages: [{ id: "m" + Math.random(), from: "ash@wocult.com", story, version, trusted: true, text, ...o }] }; };
const statusOf = async (id) => (await call("desk_list")).stories.find((x) => x.id === id).status;
const anHourLater = async () => (await mf.getD1Database("DESK_DB", "wocult-claude")).prepare("UPDATE stories SET created_at = ?").bind(new Date(Date.now() - 7200000).toISOString()).run();
let P1, draftLink, before;
await test("desk: ideas reach both editors, repeats are refused", async () => { const r = await call("desk_send_pitches", { pitches: [pitch(), pitch({ title: "Second idea for the desk", source_url: "https://example.org/two" })] }); assert.equal(r.ids?.length, 2, JSON.stringify(r)); P1 = r.ids.find((x) => x.title.startsWith("US")).id; assert.deepEqual(sent.map((m) => m.to), ["ash@wocult.com", "divya@wocult.com"]); assert.match(sent[0].subject, /^Wocult story ideas: \d+ \w+.* \(2 ideas\)$/); assert.match((await call("desk_send_pitches", { pitches: [pitch({ title: "A late extra idea", source_url: "https://example.org/late" })] })).error, /already gone out/); assert.equal(sent.length, 2); await anHourLater(); assert.match((await call("desk_send_pitches", { pitches: [pitch()] })).error, /Already pitched/); });
await test("desk: opening a link alone changes nothing; the page's own post does, once", async () => { const l = links(sent[0].html, `/pick/${P1}/draft`)[0]; const g = await hit(l); assert.match(await g.text(), /submit\(\)/); assert.equal(await statusOf(P1), "pitched"); assert.match(await (await post(l)).text(), /Draft requested.*We are writing your draft.*What happens next/s); assert.equal(await statusOf(P1), "draft_requested"); assert.equal(fires.length, 1); assert.equal(fires[0].body.text, "queue"); assert.match(await (await post(links(sent[1].html, `/pick/${P1}/pass`)[0])).text(), /Anshul is already working on this story/); assert.equal(await statusOf(P1), "draft_requested"); });
await test("desk: altered links are refused", async () => { const l = links(sent[0].html, `/pick/${P1}/draft`)[0]; assert.equal((await post(l.replace("/draft/", "/pass/"))).status, 404); assert.equal((await post(l.slice(0, -1))).status, 404); });
await test("desk: queue hands a story to one run only", async () => { const a = await call("desk_queue"), b = await call("desk_queue"); assert.equal(a.next.id, P1); assert.equal(b.next, null); before = a.next.claim; assert.match((await call("desk_send_draft", { id: P1, collection: "news", webflow_item_id: ITEM, sources: [{ name: "FR", url: "https://e.org" }], headlines: HEADS(), pictures: PICS })).error, /desk_queue/); });
const sendDraft = (claim, o = {}) => call("desk_send_draft", { id: P1, claim, collection: "news", webflow_item_id: ITEM, sources: [{ name: "Federal Register", url: "https://example.org/rule" }], headlines: HEADS(), pictures: PICS, ...o });
await test("desk: draft email shows the Webflow copy, picture and sources, never the code", async () => { wfDraft(ITEM); sent.length = 0; const r = await sendDraft(before); assert.equal(r.version, 1, JSON.stringify(r)); assert.match(sent[0].subject, /^\[Wocult #\d+ v1\]/); for (const t of ["Body text here", "cdn.x/i.jpg", "Federal Register", "reply with your 6-digit code"]) assert.ok(sent[0].html.includes(t), t); assert.ok(!sent[0].html.includes(CODE)); draftLink = links(sent[0].html, "/desk/draft/")[0]; });
await test("desk: comments by reply start a revision, handled once", async () => { reply(P1, 1, "Please shorten the second paragraph."); await tick(); await tick(); assert.equal(await statusOf(P1), "changes_requested"); const n = await call("desk_queue"); assert.equal(n.next.history.filter((h) => h.type === "comment").length, 1); assert.match(n.next.history.at(-1).text, /shorten/); reply(P1, 1, "One more thing."); await tick(); assert.match((await sendDraft(n.next.claim)).error, /desk_queue/); inbox = { ok: true, messages: [] }; const m = await call("desk_queue"); assert.equal((await sendDraft(m.next.claim)).version, 2); });
await test("desk: old drafts, forged senders and wrong codes do not publish", async () => { assert.match(await (await post(draftLink, { code: CODE })).text(), /newer draft/); reply(P1, 1, CODE); await tick(); reply(P1, 2, CODE, { trusted: false }); await tick(); reply(P1, 2, "111111"); await tick(); assert.equal(await statusOf(P1), "with_editors"); assert.ok(!deskItems.get(ITEM).lastPublished); });
await test("desk: code plus a change request holds publication and hides the code", async () => { reply(P1, 2, CODE + "\nBut change the headline first"); await tick(); assert.equal(await statusOf(P1), "changes_requested"); const n = await call("desk_queue"); assert.ok(!JSON.stringify(n).includes(CODE)); assert.equal((await sendDraft(n.next.claim)).version, 3); });
await test("desk: an edit in Webflow after the email blocks publishing", async () => { deskItems.get(ITEM).fieldData.name = "Changed"; reply(P1, 3, CODE); await tick(); assert.equal(await statusOf(P1), "with_editors"); assert.ok(!deskItems.get(ITEM).lastPublished); wfDraft(ITEM); });
await test("desk: the right code publishes that one item with today's date", async () => { sent.length = 0; reply(P1, 3, "Approved, " + CODE + "\n\nAnshul Madan\nCo-founder, Wocult"); await tick(); inbox = { ok: true, messages: [] }; assert.equal(await statusOf(P1), "published"); const i = deskItems.get(ITEM); assert.ok(i.lastPublished && i.isDraft === false); assert.ok(Date.now() - Date.parse(i.fieldData["published-iso"]) < 60000); assert.equal(i.fieldData["published-iso"], i.fieldData["published-date"]); assert.match(sent.at(-1).subject, /^Live/); assert.match((await sendDraft()).error, /already gone/); });
await test("desk: legal stories need Ajay's clearance; five wrong codes lock a story", async () => {
  const r = await call("desk_send_pitches", { pitches: [pitch({ section: "Legally Yours", kind: "editorial", title: "What your office laptop can see", source_url: "https://example.org/3" }), pitch({ title: "Lock test idea here", source_url: "https://example.org/4" })] });
  const [x, y] = ["What", "Lock"].map((t) => r.ids.find((i) => i.title.startsWith(t)).id); wfDraft(ITEM2, "What your office laptop can see"); sent.length = 0;
  assert.equal((await call("desk_send_draft", { id: x, collection: "news", webflow_item_id: ITEM2, sources: [{ name: "a source", url: "https://e.org" }], headlines: HEADS(), pictures: PICS })).version, 1);
  const l = links(sent[0].html, "/desk/draft/")[0]; assert.match(await (await post(l, { code: CODE })).text(), /Ajay has cleared/); assert.ok(!deskItems.get(ITEM2).lastPublished);
  assert.match(await (await post(l, { code: CODE, ajay: "yes" })).text(), /It is live/);
  wfDraft("c".repeat(24), "Lock test idea here"); await call("desk_send_draft", { id: y, collection: "news", webflow_item_id: "c".repeat(24), sources: [{ name: "a source", url: "https://e.org" }], headlines: HEADS(), pictures: PICS });
  const k = links(sent.at(-1).html, "/desk/draft/")[0]; for (let i = 0; i < 5; i++) await post(k, { code: "000000" }); assert.match(await (await post(k, { code: CODE })).text(), /locked/);
});
await test("desk: three pictures are offered; choosing one changes the draft and still publishes", async () => {
  await anHourLater(); const r = await call("desk_send_pitches", { pitches: [pitch({ title: "Picture choice test idea", source_url: "https://example.org/7" })] }), id = r.ids[0].id, I = "e".repeat(24); wfDraft(I, "Picture choice test idea");
  const go = (pictures) => call("desk_send_draft", { id, collection: "news", webflow_item_id: I, sources: [{ name: "a source", url: "https://e.org/x" }], headlines: HEADS(I), pictures });
  assert.ok((await go(PICS.slice(0, 2))).error); assert.match((await go([PICS[0], PICS[0], PICS[1]])).error, /different/); assert.match((await go([PICS[0], PICS[1], { ...PICS[2], url: "https://img.test/big.jpg" }])).error, /200 KB/); assert.match((await go([PICS[0], PICS[1], { ...PICS[2], url: "https://img.test/page" }])).error, /could not be opened/);
  sent.length = 0; assert.equal((await go(PICS)).version, 1); const pics = links(sent[0].html, "/desk/picture/"); assert.equal(pics.length, 3);
  await hit(pics[2]); assert.ok(!deskItems.get(I).fieldData["image-attribution"]); assert.equal((await post(pics[1].replace("/1/ash/", "/2/ash/"))).status, 404);
  assert.match(await (await post(pics[2])).text(), /Picture 3 is now/); assert.equal(deskItems.get(I).fieldData["news-image"].url, PICS[2].url); assert.equal(deskItems.get(I).fieldData["image-attribution"], PICS[2].credit); assert.equal(deskItems.get(I).isDraft, true);
  const l = links(sent[0].html, "/desk/draft/")[0]; assert.match(await (await hit(l)).text(), /img\.test\/3\.jpg/); assert.match(await (await post(l, { code: CODE })).text(), /It is live/); assert.match(await (await post(pics[0])).text(), /already live/);
});
await test("desk: the editor picks a headline and a place; the story that was there moves out", async () => {
  const db = await mf.getD1Database("DESK_DB", "wocult-claude"), CULTURE = "38d370f21c30a067ea3e297fa06dfd81", OLD = "1".repeat(24), HOT = "2".repeat(24);
  const old = (id, name, f) => deskItems.set(id, { id, posts: true, isDraft: false, lastPublished: "then", fieldData: { name, "publish-date": "2026-01-01", ...f } });
  old(OLD, "The old big story", { "section-lead": true, "affairs-page-section": CULTURE }); old(HOT, "The old hot story", { hot: true, "section-lead": true });
  const make = async (n, I) => {
    await anHourLater(); const r = await call("desk_send_pitches", { pitches: [pitch({ section: "Work Culture", kind: "editorial", title: `Placement test number ${n}`, source_url: `https://example.org/place${n}` })] }); assert.ok(r.ids, JSON.stringify(r)); const id = r.ids[0].id;
    lastName = `Placement test number ${n}`; deskItems.set(I, { id: I, posts: true, isDraft: true, lastPublished: null, fieldData: { name: lastName, slug: `place-${n}`, body: "<p>Body.</p><p>Lead picture: Old Name on <a href=\"https://old.test\">Pexels</a></p>", "post-image": { url: "https://cdn.x/i.jpg", alt: "A desk" } } });
    const send = (h) => call("desk_send_draft", { id, collection: "posts", webflow_item_id: I, sources: [{ name: "a source", url: "https://e.org" }], headlines: h, pictures: PICS });
    assert.match((await send(["Something else entirely", ...HEADS().slice(1)])).error, /exactly the title/); assert.match((await send([lastName, lastName, "A third headline to choose from"])).error, /different/);
    sent.length = 0; assert.equal((await send(HEADS())).version, 1); return links(sent[0].html, "/desk/draft/")[0];
  };
  // Before the page design is live, only the safe spots are offered.
  const A = "3".repeat(24), a = await make(1, A); assert.match(sent[0].html, /A second headline to choose from/); assert.match(sent[0].html, /Where it will appear/);
  let h = await (await hit(a)).text(); assert.ok(!h.includes("What&#39;s Hot") && !h.includes("What's Hot")); await post(a, { code: CODE, spot: "lead", front: "hot" });
  let f = deskItems.get(A).fieldData; assert.equal(f.trending, true); assert.equal(f["affairs-page-section"], CULTURE); assert.equal(f["section-lead"], false); assert.ok(!f.hot); assert.equal(f.name, "Placement test number 1");
  await db.prepare("INSERT INTO meta (key, value) VALUES ('leads_ready', '1')").run(); await db.prepare("DELETE FROM meta WHERE key = 'mail_checked'").run(); await tick();
  const B = "4".repeat(24), b = await make(2, B); h = await (await hit(b)).text(); assert.match(h, /There now: The old big story/); assert.match(h, /There now: The old hot story/);
  assert.match(await (await post(b, { code: "000000", headline: "2", spot: "lead" })).text(), /value="lead" checked/);
  await post(links(sent[0].html, "/desk/picture/")[1]); assert.ok(!deskItems.get(B).fieldData.body.includes("Old Name")); assert.ok(deskItems.get(B).fieldData.body.includes(PICS[1].credit) && deskItems.get(B).fieldData.body.includes(PICS[1].source_url)); assert.match(deskItems.get(B).fieldData.body, /^<p>Body\.<\/p>/);
  const done = await (await post(b, { code: CODE, headline: "2", spot: "lead", front: "hot" })).text(); assert.match(done, /It is live/); assert.match(done, /A third headline/);
  f = deskItems.get(B).fieldData; assert.equal(f.name, "A third headline to choose from"); assert.equal(f.slug, "place-2"); assert.equal(f["section-lead"], true); assert.equal(f.hot, true); assert.equal(f.trending, true);
  assert.equal(deskItems.get(OLD).fieldData["section-lead"], false); assert.equal(deskItems.get(HOT).fieldData.hot, false); assert.equal(deskItems.get(HOT).fieldData["section-lead"], true); assert.equal(deskItems.get(OLD).fieldData["publish-date"], "2026-01-01");
  assert.match(sent.at(-1).html, /Where it is/);
});
await test("desk: one editor picks or passes, the other is told and cannot pick it too", async () => {
  await anHourLater(); const r = await call("desk_send_pitches", { pitches: [pitch({ title: "Shared pick test idea", source_url: "https://example.org/s1" }), pitch({ title: "Shared pass test idea", source_url: "https://example.org/s2" })] });
  const [x, y] = ["Shared pick", "Shared pass"].map((t) => r.ids.find((i) => i.title.startsWith(t)).id), mails = sent.slice(-2), ash = mails.find((m) => m.to.startsWith("ash")).html, div = mails.find((m) => m.to.startsWith("divya")).html;
  sent.length = 0; await post(links(ash, `/pick/${x}/draft`)[0]);
  assert.deepEqual(sent.map((m) => m.to), ["divya@wocult.com"]); assert.match(sent[0].subject, /Anshul has picked: Shared pick/); await tick(); assert.equal(sent.length, 1);
  assert.match(await (await post(links(div, `/pick/${x}/draft`)[0])).text(), /Anshul is already working on this story/); assert.match(await (await post(links(div, `/pick/${x}/pass`)[0], { note: "mine" })).text(), /Anshul is already working/);
  assert.equal(await statusOf(x), "draft_requested");
  await post(links(ash, `/pick/${y}/pass`)[0]); assert.equal(sent.length, 1);
  assert.match(await (await post(links(div, `/pick/${y}/draft`)[0])).text(), /Anshul has passed this story[\s\S]*work on it any more/); assert.equal(await statusOf(y), "passed");
  await post(links(ash, `/pick/${y}/work`)[0]); assert.equal(await statusOf(y), "work_requested");
  const n = [await call("desk_queue"), await call("desk_queue")].find((q) => q.next?.id === x), I = "5".repeat(24); wfDraft(I, "Shared pick test idea"); sent.length = 0;
  assert.equal((await call("desk_send_draft", { id: x, claim: n.next.claim, collection: "news", webflow_item_id: I, sources: [{ name: "a source", url: "https://e.org" }], headlines: HEADS(), pictures: PICS })).version, 1);
  const [a, b] = ["ash", "divya"].map((w) => links(sent.find((m) => m.to.startsWith(w)).html, "/desk/draft/")[0]);
  assert.match(await (await post(b, { comment: "Shorter please" })).text(), /We have your changes/); assert.match(await (await hit(a)).text(), /Divya is already working on this draft/);
  assert.match(await (await post(a, { comment: "Keep these words" })).text(), /Keep these words/); assert.match(await (await post(b, { comment: "One more thing" })).text(), /We have your changes/);
  await (await mf.getD1Database("DESK_DB", "wocult-claude")).prepare("UPDATE stories SET status = 'passed' WHERE id IN (?, ?)").bind(x, y).run();
});
await test("desk: a note added while a draft is being written is not missed", async () => {
  await anHourLater(); const r = await call("desk_send_pitches", { pitches: [pitch({ title: "Late note test idea", source_url: "https://example.org/6" })] }), id = r.ids[0].id, l = links(sent.at(-1).html, `/pick/${id}/draft`)[0];
  await post(l); const n = await call("desk_queue"); await post(l, { note: "Explain a revised return" }); wfDraft("d".repeat(24), "Late note test idea");
  const go = (claim) => call("desk_send_draft", { id, claim, collection: "news", webflow_item_id: "d".repeat(24), sources: [{ name: "a source", url: "https://e.org" }], headlines: HEADS(), pictures: PICS });
  sent.length = 0; const first = await go(n.next.claim); assert.match(first.error, /Explain a revised return/); assert.equal(sent.length, 0); const c = first.error.match(/claim "([^"]+)"/)[1]; assert.equal((await go(c)).version, 1);
});
await test("desk: every confirmation says what happens next, and a late note is handed back", async () => {
  await anHourLater(); const n0 = sent.length, r = await call("desk_send_pitches", { pitches: [{ section: "Signals", kind: "editorial", coverage: [], title: "Notice periods are getting longer across India", angle: "What a longer notice period does to people who want to change jobs.", source_name: "Survey", source_url: "https://example.com/notice", story_time: "26 December 2026" }] }); assert.ok(!r.error, JSON.stringify(r));
  const w = links(sent[n0].html, "/pick/").find((x) => x.includes("/work/")), first = await (await post(w)).text(); assert.match(first, /What should change\?/); assert.match(first, /What happens next.*only the idea, not a draft/s);
  const ok = await (await post(w, { note: "Make it relatable" })).text(); assert.match(ok, /We have your note.*What happens next.*click Draft it in that email/s);
  const db = await mf.getD1Database("DESK_DB", "wocult-claude"), id = Number(w.match(/pick\/(\d+)\//)[1]); await db.prepare("UPDATE stories SET status = 'pitched' WHERE id = ?").bind(id).run();
  const late = await (await post(w, { note: "One more thought" })).text(); assert.match(late, /came a little late/); assert.match(late, /One more thought/); assert.equal((await db.prepare("SELECT count(*) n FROM events WHERE story_id = ? AND type = 'note'").bind(id).first()).n, 1);
  await db.prepare("UPDATE stories SET status = 'passed' WHERE id = ?").bind(id).run();
});
await test("desk: notes arrive as readable paragraphs and lists, and cannot add HTML", async () => {
  await anHourLater(); const r = await call("desk_send_pitches", { pitches: [pitch({ title: "Readable note test idea", source_url: "https://example.org/5" })] }); const id = r.ids[0].id; await post(links(sent.at(-1).html, `/pick/${id}/draft`)[0]); const n = await call("desk_queue"); assert.equal(n.next.id, id); sent.length = 0;
  await call("desk_send_note", { id, claim: n.next.claim, message: "The paper would not open.\n\nWhat we know:\n- It came out on 24 December.\n- Nothing is <script>binding</script>.\n\n1. Try **again**\n2. See https://example.org/a?b=1." });
  const h = sent[0].html; assert.match(sent[0].subject, /Not drafted yet/); for (const t of ["<p style=\"margin:0 0 14px\">The paper would not open.</p>", "<b>What we know:</b>", "</li><li", "<ol", "<b>again</b>", "example.org/a?b=1</a>.", "Try the draft again"]) assert.ok(h.includes(t), t); assert.ok(!h.includes("<script>binding"));
});
await test("desk: a live story offers LinkedIn posts, drawn from the fixed template", async () => {
  const live = sent.length; const o = await call("desk_offer_social", { id: P1 }); assert.equal(o.email?.Anshul, "sent", JSON.stringify(o)); const l = links(sent[live].html, "/desk/social/")[0];
  assert.match(await (await hit(l)).text(), /submit\(\)/); assert.ok((await call("desk_offer_social", { id: P1 })).email); assert.equal((await post(l.slice(0, -1))).status, 404);
  assert.match(await (await post(l)).text(), /We are on it/); assert.match(await (await post(l)).text(), /Already on it/); await post(l, { note: "Keep it short" });
  let n = await call("desk_queue"); while (n.next && !/LinkedIn/.test(n.next.wanted)) n = await call("desk_queue"); assert.equal(n.next.id, P1); assert.match(n.next.live_url, /wocult\.com/); assert.equal(n.next.editors_notes[0].text, "Keep it short"); assert.equal((await call("desk_queue")).next, null);
  const base = { headline: "Late filing closes on 31 December", text: "You can still file a late return, but there is a fee of up to Rs 5,000. After that date it costs more.", alt: "Rupee notes and coins on a table" }, ph = { title: "Late filing closes on 31 December", photo_url: "https://img.test/1.jpg", photo_credit: "Photo: A B, Unsplash" };
  const slide = { title: "What the <late> fee is", rows: [{ label: "Total income above Rs 5 lakh", value: "Rs 5,000" }], highlight: "Interest is extra." }, last = { title: "What to do now", paragraphs: ["File before the deadline. Full story in the first comment."] };
  const posts = [{ ...base, ...ph, angle: "The deadline", format: "photo", recommended: true }, { ...base, angle: "The cost", format: "number", number: "Rs 5,000", line: "is the late fee above Rs 5 lakh", source: "Source: Tax Department" }, { ...base, ...ph, angle: "What to do now", format: "carousel", source: "Source: Tax Department", slides: [slide, slide, last] }];
  const go = (o = {}, p = posts) => call("desk_send_social", { id: P1, claim: n.next.claim, preview: false, posts: p, ...o });
  assert.match((await go({ claim: "x" })).error, /desk_queue/); assert.match((await go({}, [{ ...posts[0], text: base.text + " #tax" }, posts[1], posts[2]])).error, /hashtag/); assert.match((await go({}, [{ ...posts[0], headline: "Late filing \u2014 the end" }, posts[1], posts[2]])).error, /em dash/); assert.match((await go({}, [{ ...posts[0], photo_url: undefined }, posts[1], posts[2]])).error, /photo_url/);
  const before = sent.length, v = await go({ preview: true }); assert.equal(v.look_at?.length, 3, JSON.stringify(v)); assert.equal(sent.length, before); assert.deepEqual(drawn.map((x) => x.kind), ["screenshot", "screenshot", "screenshot", "pdf"]); assert.ok(drawn[2].html.includes("&lt;late&gt;") && drawn[2].html.includes("4 of 4") && drawn[2].html.includes("Rs&nbsp;5,000"));
  const r = await go(); assert.equal(r.version, 1, JSON.stringify(r)); assert.equal(drawn.length, 4); const m = sent[before]; assert.match(m.subject, /^LinkedIn: /); const p = links(m.html, "/desk/post/"); assert.equal(p.length, 3);
  const h = await (await hit(p[2])).text(); for (const x of ["Late filing closes on 31 December", "First comment: Full story: https://www.wocult.com/news/us-rule", "Post on LinkedIn"]) assert.ok(h.includes(x), x); assert.ok(!/Download|post it yourself|Instagram/.test(h)); assert.match(await (await post(p[2], { instagram: "yes" })).text(), /LinkedIn first/);
  assert.equal((await hit("/desk/art/../x")).status, 404);
  await call("desk_status").then((x) => assert.equal(x.linkedin_posting, "ready: Wocult"));
  const db = await mf.getD1Database("DESK_DB", "wocult-claude"), state = async () => (await db.prepare("SELECT status FROM social WHERE story_id = ?").bind(P1).first()).status, later = () => db.prepare("UPDATE social SET updated_at = ?").bind(new Date(Date.now() - 60000).toISOString()).run();
  assert.match(h, /Post on LinkedIn/); assert.match(await (await post(p[2], { code: "000000" })).text(), /not right/); assert.equal(buffer.posts.length, 0);
  buffer.refuse = "Too long"; assert.match(await (await post(p[2], { code: CODE })).text(), /Too long.*Nothing was posted/); assert.equal(await state(), "with_editors"); buffer.refuse = null;
  buffer.channels[1].isDisconnected = true; assert.match(await (await post(p[2], { code: CODE })).text(), /lost its connection/); buffer.channels[1].isDisconnected = false;
  const twice = await Promise.all([post(p[2], { code: CODE }), post(p[0], { code: CODE })]); await Promise.all(twice.map((x) => x.text())); assert.equal(buffer.posts.length, 1); assert.equal(await state(), "posting");
  await db.prepare("UPDATE social SET status = 'with_editors'").run(); buffer.posts.length = 0; const went = await (await post(p[2], { code: CODE })).text(); assert.match(went, /going out/); assert.match(went, /Download for Instagram<\/button>.*id="close"/s); assert.match(await (await hit(p[0])).text(), /has already sent this story to LinkedIn.*Download for Instagram/s);
  const pdf = await hit(new URL(buffer.uploads.at(-1).url).pathname); assert.equal(pdf.headers.get("content-type"), "application/pdf"); await pdf.arrayBuffer();
  const bp = buffer.posts[0]; assert.equal(bp.channelId, "c1"); assert.equal(bp.mode, "shareNow"); assert.deepEqual(bp.assets, [{ document: { id: "as1", title: ph.title } }]); assert.match(bp.metadata.linkedin.firstComment, /^Full story: https:\/\/www\.wocult\.com\/news\/us-rule$/); assert.match(buffer.uploads.at(-1).url, /\/desk\/art\/[\w-]{43}\.pdf$/);
  await later(); const mails = sent.length; await tick(); assert.equal(await state(), "posting"); buffer.state = "sent"; await tick(); assert.equal(await state(), "posted"); assert.equal(sent.length, mails + 2); assert.match(sent[mails].subject, /^Posted on LinkedIn/); assert.match(sent[mails].html, /Get it for Instagram/); assert.equal((await hit(links(sent[mails].html, "/desk/post/")[0])).status, 200);
  const dn = drawn.length, ig = await post(p[2], { instagram: "yes" }), at = ig.headers.get("location"); assert.equal(ig.status, 303, await ig.text()); assert.match(at, /\/desk\/instapost\/\d+\/1\/0\/ash\//); assert.ok(!drawn.slice(dn).some((d) => d.kind === "pdf")); assert.ok(!drawn.slice(dn).some((d) => /first comment/i.test(d.html))); assert.ok(drawn.slice(dn).some((d) => /Full story on wocult\.com/.test(d.html)));
  const igp = await (await hit(new URL(at).pathname)).text(); assert.match(igp, /Save the 4 pictures/); assert.equal((await post(p[2], { instagram: "yes" })).headers.get("location"), at); assert.match((await post(p[0], { instagram: "yes" })).headers.get("location"), /\/1\/1\/ash\//); await db.prepare("DELETE FROM instagram").run(); assert.ok(!sent[mails].html.includes("One thing left")); assert.match(await (await post(p[0], { code: CODE })).text(), /already gone/); assert.equal(buffer.posts.length, 1);
  await db.prepare("UPDATE social SET status = 'with_editors'").run(); buffer.refuse = "crash"; assert.match(await (await post(p[0], { code: CODE })).text(), /may or may not/); assert.equal(await state(), "post_unsure"); buffer.refuse = null; await db.prepare("UPDATE social SET status = 'with_editors'").run();
  assert.match(await (await post(p[0], { comment: "Make the headline shorter" })).text(), /We have your changes/); const again = await call("desk_queue"); assert.equal(again.next.wanted, "change the LinkedIn posts"); assert.match(again.next.editors_notes.at(-1).text, /About angle 1: Make/); assert.equal(again.next.last_posts[0].angle, "The deadline"); assert.equal(await statusOf(P1), "published");
  const told = sent.length; await call("desk_send_note", { id: P1, claim: again.next.claim, message: "The photo could not be opened." }); assert.match(sent[told].subject, /not made yet/); assert.match(sent[told].html, /could not be opened/); assert.equal((await call("desk_queue")).next, null);
});
await test("desk: Instagram offers one image or a carousel, and posts the one chosen with the code", async () => {
  const live = sent.length; assert.match((await call("desk_offer_social", { id: P1 })).error, /already been asked/); assert.equal(sent.length, live);
  const l = `/desk/instagram/${P1}/ash/${createHmac("sha256", "k".repeat(40)).update(`instagram|${P1}|ash`).digest("base64url")}`; assert.match(await (await hit(l)).text(), /Work on socials/); assert.equal((await post(l.replace("/instagram/", "/social/"))).status, 404); assert.match(await (await post(l)).text(), /one image or a carousel/); await post(l, { note: "Warm photo please" });
  const n = await call("desk_queue"); assert.equal(n.next.wanted, "make the Instagram posts"); assert.equal(n.next.network, "instagram"); assert.deepEqual(n.next.editors_notes.map((x) => x.text), ["Warm photo please"]); assert.match(n.next.how, /Instagram posts/);
  const base = { headline: "Late filing closes on 31 December", text: "You can still file a late return, but there is a fee of up to Rs 5,000. After that date it costs more.", alt: "Rupee notes and coins on a table" }, ph = { title: "Late filing closes on 31 December", photo_url: "https://img.test/1.jpg", photo_credit: "Photo: A B, Unsplash" }, slide = { title: "What the late fee is", paragraphs: ["Interest is charged as well as the fee."] };
  const one = { ...base, ...ph, angle: "The deadline", format: "photo" }, num = { ...base, angle: "The cost", format: "number", number: "Rs 5,000", line: "is the late fee above Rs 5 lakh", source: "Source: Tax Department" }, many = { ...base, ...ph, angle: "What to do now", format: "carousel", recommended: true, source: "Source: Tax Department", slides: [slide, { ...slide, title: "What interest costs" }, { ...slide, title: "Full story on wocult.com" }] };
  const go = (posts, o = {}) => call("desk_send_social", { id: P1, claim: n.next.claim, preview: false, posts, ...o });
  assert.match((await go([one, num, { ...one, recommended: true }])).error, /at least one of each/); assert.match((await go([one, num, { ...many, text: `${base.text} Full story in the first comment.` }])).error, /wocult\.com/); assert.match((await go([one, num, many], { network: "linkedin" })).error, /for Instagram/);
  const d0 = drawn.length, v = await go([one, num, many], { preview: true }); assert.equal(v.look_at?.length, 3, JSON.stringify(v)); assert.ok(!drawn.slice(d0).some((x) => x.kind === "pdf"));
  const m0 = sent.length, r = await go([one, num, many]); assert.equal(r.version, 1, JSON.stringify(r)); const m = sent[m0]; assert.match(m.subject, /^Instagram: /); for (const x of ["Option 1: One image", "Option 3: Carousel of 4 images", "Choose one image or a carousel"]) assert.ok(m.html.includes(x), x);
  const p = links(m.html, "/desk/instapost/"); assert.equal(p.length, 3); assert.match(m.html, /on your phone/);
  const db = await mf.getD1Database("DESK_DB", "wocult-claude"), ph1 = await hit(p[2]), hand = await ph1.text(); assert.match(ph1.headers.get("content-security-policy"), /connect-src 'self'/); for (const x of ["Save the 4 pictures", "Add music", "Sound Collection", "I have posted it", "wocult-", "Read the full story on wocult.com."]) assert.ok(hand.includes(x), x); assert.ok(!hand.includes("6-digit")); assert.equal(links(hand, "/desk/art/").length, 4); new Function(hand.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)[1]);
  assert.match(await (await post(p[2], { code: CODE })).text(), /Add music/); assert.equal(buffer.posts.filter((b) => b.channelId === "c2").length, 0);
  const mk = sent.length; assert.match(await (await post(p[2], { done: "yes" })).text(), /noted.*What happens next/s); assert.equal(sent.length, mk + 1); assert.match(sent[mk].subject, /^Posted on Instagram/); assert.match(await (await post(p[0], { done: "yes" })).text(), /already noted/); assert.match(await (await hit(p[0])).text(), /has already posted this story/); assert.equal(sent.length, mk + 1);
  await db.prepare("UPDATE instagram SET status = 'with_editors'").run(); await db.prepare("INSERT INTO meta (key, value) VALUES ('instagram_auto', '1')").run();
  const h = await (await hit(p[2])).text(); assert.equal(links(h, "/desk/art/").length, 4); assert.ok(h.includes("Read the full story on wocult.com.") && !h.includes("first comment") && h.includes("Post on Instagram")); assert.equal((await hit(p[2].replace("/instapost/", "/post/"))).status, 404);
  buffer.posts.length = 0; buffer.uploads.length = 0; assert.match(await (await post(p[2], { code: CODE })).text(), /Instagram is not connected in Buffer yet.*Nothing was posted/); assert.equal(buffer.posts.length, 0);
  buffer.channels.push({ id: "c2", name: "wocult", displayName: "Wocult", service: "instagram", type: "business", isDisconnected: false }); assert.match((await call("desk_status")).instagram_posting, /^ready: Wocult/);
  assert.match(await (await post(p[2], { code: "000000" })).text(), /not right/); assert.equal(buffer.posts.length, 0); assert.match(await (await post(p[2], { code: CODE })).text(), /going out on Instagram/);
  const bp = buffer.posts[0]; assert.equal(bp.channelId, "c2"); assert.deepEqual(bp.assets.map((x) => x.image.id), [1, 2, 3, 4].map((i) => `img:wocult-${i}.jpg`)); assert.equal(new Set(buffer.uploads.map((x) => x.url)).size, 4); assert.match(bp.assets[1].image.metadata.altText, /^Slide 2 of 4/); assert.deepEqual(bp.metadata, { instagram: { type: "post", shouldShareToFeed: true } }); assert.match(bp.text, /^Late filing.*wocult\.com\.$/s);
  await db.prepare("UPDATE instagram SET updated_at = ?").bind(new Date(Date.now() - 60000).toISOString()).run(); buffer.state = "sent"; const m1 = sent.length; await tick(); assert.match(sent[m1].subject, /^Posted on Instagram/); assert.match(await (await post(p[0], { code: CODE })).text(), /already gone to Instagram/); assert.equal(buffer.posts.length, 1);
  await db.prepare("UPDATE instagram SET status = 'with_editors'").run(); buffer.posts.length = 0; assert.match(await (await post(p[0], { code: CODE })).text(), /going out/); assert.equal(buffer.posts[0].assets.length, 1); assert.equal(buffer.posts[0].assets[0].image.metadata.altText, base.alt);
  await db.prepare("UPDATE instagram SET status = 'with_editors'").run(); assert.match(await (await post(p[0], { comment: "Bigger photo" })).text(), /We have your changes/); const again = await call("desk_queue"); assert.equal(again.next.wanted, "change the Instagram posts"); assert.match(again.next.editors_notes.at(-1).text, /About option 1/); const told = sent.length; await call("desk_send_note", { id: P1, claim: again.next.claim, message: "The photo could not be opened." }); assert.match(sent[told].subject, /^Instagram posts not made yet/); assert.equal((await call("desk_queue")).next, null);
  await db.prepare("DELETE FROM instagram").run(); await db.prepare("DELETE FROM meta WHERE key = 'instagram_auto'").run();
});
await test("desk: a live email can be sent again to one editor", async () => { const n = sent.length, db = await mf.getD1Database("DESK_DB", "wocult-claude"); await db.prepare("INSERT INTO meta (key, value) VALUES ('resend_live', ?)").bind(`${P1}:ash`).run(); await tick(); await tick(); assert.deepEqual(sent.slice(n).map((m) => m.to), ["ash@wocult.com"]); assert.match(sent[n].html, /Work on socials/); });
await test("desk: a live email that was cut off or refused is sent by the next check, once each", async () => { const n = sent.length, db = await mf.getD1Database("DESK_DB", "wocult-claude"); await db.prepare("INSERT INTO meta (key, value) VALUES (?, 'divya')").bind(`live_due:${P1}`).run(); mailWorks = false; await tick(); mailWorks = true; assert.equal(sent.length, n); await tick(); await tick(); assert.deepEqual(sent.slice(n).map((m) => m.to).sort(), ["ash@wocult.com", "divya@wocult.com"]); assert.match(sent[n].html, /Divya approved this/); });
await test("desk: ideas say who has covered the story, earliest first, and never invent a time", async () => {
  await anHourLater(); const P = (coverage, title = "Coverage story for testing") => call("desk_send_pitches", { pitches: [pitch({ title, source_url: "https://example.org/cov", coverage })] }), n = sent.length;
  assert.match((await P(undefined)).error, /Add coverage/); assert.ok((await P([{ outlet: "Mint", url: "https://m.test/a", published: "yesterday" }])).error); assert.match((await P([{ outlet: "Mint", url: "https://m.test/a", published: "2099-01-01" }])).error, /Check the link and the time/); assert.match((await P([{ outlet: "Mint", url: "javascript:1", published: "2026-01-02" }])).error, /Check the link/); assert.equal(sent.length, n);
  const r = await P([{ outlet: "Business Standard", url: "https://bs.test/a", published: new Date(Date.now() - 3600000).toISOString() }, { outlet: "The <b>Mint", url: "https://m.test/a", published: "2026-01-02" }]); assert.ok(r.ids, JSON.stringify(r));
  const h = sent[n].html; assert.match(h, /Already covered by.*The &lt;b&gt;Mint<\/a>, 2 Jan[^<]* \(time not given\).*Business Standard<\/a>, \d+ \w+[^<]*\d+:\d\d [ap]m<\/li>/s);
  const id = r.ids[0].id; await post(links(h, `/pick/${id}/work`)[0]); const q = await call("desk_queue"), m = sent.length; const again = await call("desk_send_pitches", { pitches: [(({ coverage, ...x }) => x)(pitch({ id, claim: q.next.claim, title: "Coverage story, sharper", source_url: "https://example.org/cov" }))] }); assert.ok(again.ids, JSON.stringify(again)); assert.match(sent[m].html, /Business Standard/); await post(links(sent[m].html, `/pick/${id}/pass`)[0]);
});
await test("desk: the live status page follows a story from click to draft", async () => {
  await anHourLater(); const db = await mf.getD1Database("DESK_DB", "wocult-claude"), n = sent.length, r = await call("desk_send_pitches", { pitches: [pitch({ title: "Live status story for testing", source_url: "https://example.org/live" })] }); assert.ok(r.ids, JSON.stringify(r)); const id = r.ids[0].id;
  const l = links(sent[n].html, `/pick/${id}/draft`)[0], h = await (await post(l)).text(), url = h.match(/\/desk\/status\/[^"]+/)[0], read = async () => (await hit(url)).json(), age = (m) => db.prepare("UPDATE stories SET chosen_at = ? WHERE id = ?").bind(new Date(Date.now() - m * 60000).toISOString(), id).run();
  let s = await read(); assert.equal(s.state, "working"); assert.match(s.html, /Request received, \d+:\d\d [ap]m.*Starting/s); assert.ok(s.left > 2 * 60000 && s.left < 21 * 60000); assert.match(s.due, /^Expected around \d+:\d\d [ap]m/);
  assert.equal((await hit(url.replace("/ash/", "/divya/"))).status, 404); assert.equal((await hit(url.slice(0, -1))).status, 404);
  const q = await call("desk_queue"); assert.equal(q.next.id, id); s = await read(); assert.match(s.html, /Work started/); assert.match(await (await post(links(sent[n + 1].html, `/pick/${id}/draft`)[0])).text(), /Anshul is already working on this story.*Work started/s);
  await age(15); assert.ok((await read()).left < 21 * 60000); await age(31); s = await read(); assert.equal(s.state, "stuck"); assert.ok(s.html.includes(`#${id}`)); await age(1);
  const other = "c".repeat(24); wfDraft(other, "Live status story for testing"); const sentDraft = await call("desk_send_draft", { id, claim: q.next.claim, collection: "news", webflow_item_id: other, sources: [{ name: "FR", url: "https://e.org" }], headlines: HEADS(), pictures: PICS }); assert.equal(sentDraft.version, 1, JSON.stringify(sentDraft));
  s = await read(); assert.equal(s.state, "done"); assert.equal(s.title, "Your draft is ready"); assert.equal((await hit(s.html.match(/href="([^"]+)"/)[1])).status, 200); assert.match(await (await post(l)).text(), /Your draft is ready/);
  await db.prepare("UPDATE stories SET status = 'pitched' WHERE id = ?").bind(id).run(); await db.prepare("INSERT INTO events (story_id, at, who, type) VALUES (?, ?, 'claude', 'desk_note')").bind(id, new Date().toISOString()).run(); assert.equal((await read()).state, "problem");
  await db.prepare("UPDATE stories SET status = 'passed' WHERE id = ?").bind(id).run();
});
await test("desk: status is clear and shows no secrets", async () => { const r = await call("desk_status"); assert.equal(r.publish_code_ready, true); assert.equal(r.replies_by_email, true); assert.ok(!JSON.stringify(r).includes(CODE) && !JSON.stringify(r).includes("tok")); });
await test("sixth sign-in attempt in a minute is blocked", async () => { let last; for (let i = 0; i < 7; i++) last = await hit(authUrl, { method: "POST", body: new URLSearchParams({ password: "no" }) }); assert.equal(last.status, 429); });
console.log(`\n${passed} passed`); await mf.dispose();
