import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createServer } from "./tools.js";
import { desk, deskSite, PEOPLE } from "./desk.js";
import { board } from "./board.js";
import { escapeHtml, sameSecret } from "./lib.js";

const RESOURCE = "https://wocult-claude.anmadaan.workers.dev/mcp";
const CALLBACKS = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

const page = (body, status = 200) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wocult for Claude</title><style>body{font:16px/1.5 system-ui,sans-serif;background:#FAF7F2;color:#2E2E30;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:380px;padding:24px}h1{font-size:24px}label{display:block;font-weight:600;margin:20px 0 6px}input{width:100%;box-sizing:border-box;padding:12px;font:inherit;border:1px solid #7A756E;border-radius:6px}button{margin-top:16px;width:100%;padding:12px;font:inherit;font-weight:600;background:#FFC500;color:#2E2E30;border:0;border-radius:6px;cursor:pointer}.error{color:#A32020}</style><main>${body}</main></html>`, {
  status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" }
});
const form = (error = "") => page(`<h1>Connect Claude to Wocult Intelligence</h1><p>Claude will be able to read the editorial system and save drafts and calendar entries. It can email ideas and drafts to the two editors. It cannot publish: that takes their 6-digit code.</p>${error && `<p class="error" role="alert">${escapeHtml(error)}</p>`}<form method="post"><label for="p">Sign-in password</label><input id="p" name="password" type="password" autocomplete="current-password" required autofocus><button>Connect</button></form>`, error ? 401 : 200);

// The desk's database can be unavailable, for example when its daily limit is reached. Say plainly that nothing was saved.
const LIMIT = /exceeded.*(limit|quota)|daily row (read|write)/i;
const sorry = (e) => page(LIMIT.test(e?.message) ? "<h1>The desk is paused</h1><p>It has reached its daily database limit, so <b>what you just pressed was not saved</b>. Your stories are safe.</p><p>It starts again at 5:30 am Indian time. Please press the button again then.</p>" : "<h1>That did not work</h1><p>Something went wrong on our side, so this may not have been saved. Please go back and try again in a minute.</p>", 503);
// Tells both editors once a day if the desk stops. The note that it was sent is kept outside the database.
async function warnStopped(env, e) {
  if (!LIMIT.test(e?.message)) return;
  const key = `desk-paused-${new Date().toISOString().slice(0, 10)}`; if (await env.DESK_ART.head(key)) return;
  await env.DESK_ART.put(key, "sent");
  for (const p of Object.values(PEOPLE)) await env.DESK_MAIL.send({ to: p.email, subject: "Wocult desk: paused until 5:30 am", html: "<h1>The desk is paused until 5:30 am</h1><p>It has reached its daily database limit. Until then there are no new ideas or alerts, and the buttons in desk emails do not work. Your stories are safe, and wocult.com is not affected.</p>" }).catch(() => {});
}

const site = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/") return page("<h1>Wocult for Claude</h1><p>This is a private connector.</p>");
    if (url.pathname === "/desk/board") { const work = board(request, env); ctx.waitUntil(work.catch(() => {})); return work; }
    if (url.pathname.startsWith("/desk/")) {
      // Finish the work even if the tab is closed or the button is pressed twice.
      const work = deskSite(request, env).catch((e) => { console.error("desk", e?.message); return sorry(e); });
      ctx.waitUntil(work.catch(() => {}));
      return work;
    }
    if (url.pathname !== "/authorize") return new Response("Not found", { status: 404 });
    if (!["GET", "POST"].includes(request.method)) return new Response("Method not allowed", { status: 405 });
    if (String(env.ACCESS_PASSWORD || "").length < 20) return page("<h1>Setup is not finished</h1><p>Add an ACCESS_PASSWORD secret of at least 20 characters.</p>", 503);
    let auth;
    try { auth = await env.OAUTH_PROVIDER.parseAuthRequest(request.method === "POST" ? new Request(url, { headers: request.headers }) : request); }
    catch { return page("<h1>This sign-in link is not valid</h1><p>Start again from Claude.</p>", 400); }
    if (!CALLBACKS.includes(auth.redirectUri)) return page("<h1>Only Claude can connect here</h1>", 400);
    if (request.method === "GET") return form();
    const { success } = await env.LOGIN_LIMITER.limit({ key: request.headers.get("CF-Connecting-IP") || "unknown" });
    if (!success) return page("<h1>Too many attempts</h1><p>Wait a minute and try again.</p>", 429);
    const given = (await request.formData().catch(() => null))?.get("password") || "";
    if (!(await sameSecret(given, env.ACCESS_PASSWORD))) return form("That password is not right.");
    const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({ request: auth, userId: "wocult-owner", metadata: {}, scope: ["wocult"], props: { owner: true } });
    return new Response(null, { status: 302, headers: { Location: redirectTo, "Cache-Control": "no-store" } });
  }
};

const api = {
  async fetch(request, env, ctx) {
    if (ctx.props?.owner !== true) return new Response("Forbidden", { status: 403 });
    return createMcpHandler(() => createServer(env)).fetch(request);
  }
};

const provider = new OAuthProvider({
  apiRoute: "/mcp", apiHandler: api, defaultHandler: site,
  authorizeEndpoint: "/authorize", tokenEndpoint: "/token", clientRegistrationEndpoint: "/register",
  scopesSupported: ["wocult"], requiredScopes: ["wocult"],
  accessTokenTTL: 3600, refreshTokenTTL: 30 * 86400, refreshTokenIdleTTL: 30 * 86400,
  resourceMetadata: { resource: RESOURCE, resource_name: "Wocult Intelligence" },
  clientRegistrationCallback: ({ clientMetadata }) => {
    const uris = clientMetadata.redirect_uris;
    if (!Array.isArray(uris) || !uris.length || !uris.every((u) => CALLBACKS.includes(u))) return { code: "invalid_redirect_uri", description: "Only Claude can connect here." };
  }
});

export default {
  fetch: (request, env, ctx) => provider.fetch(request, env, ctx),
  // Every minute: read new replies to desk emails, and restart anything left waiting.
  scheduled: (event, env, ctx) => ctx.waitUntil(desk(env).tick().catch((e) => { console.error("tick", e?.message); return warnStopped(env, e); }))
};
