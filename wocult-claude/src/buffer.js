// Posts an approved post to Wocult's LinkedIn page or Instagram account through Buffer. Called only after an editor's 6-digit code.
import { ToolError, need } from "./lib.js";
import { annotations } from "./tags.js";

const auth = (env) => ({ Authorization: `Bearer ${String(env.BUFFER_API_KEY).trim()}`, "Content-Type": "application/json" });
export const bufferReady = (env) => Boolean(String(env.BUFFER_API_KEY || "").trim());

async function gql(env, query, variables = {}) {
  const r = await fetch("https://api.buffer.com", { method: "POST", headers: auth(env), body: JSON.stringify({ query, variables }) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 || r.status === 403) throw new ToolError("Buffer did not accept the key. It may have expired. Create a new one in Buffer and replace BUFFER_API_KEY in Cloudflare.");
  if (!r.ok || d.errors?.length) throw new ToolError(`Buffer refused the request (${r.status}): ${String(d.errors?.[0]?.message || "").slice(0, 200)}`);
  return d.data;
}

// Only a LinkedIn company page, or an Instagram account, with Wocult in its name is ever used.
export async function wocultPage(env, network = "linkedin") {
  const insta = network === "instagram", what = insta ? "Instagram account" : "LinkedIn page";
  need(bufferReady(env), "Buffer is not connected yet.");
  const orgs = (await gql(env, "query { account { organizations { id } } }")).account.organizations, found = [];
  for (const o of orgs) for (const c of (await gql(env, "query($input: ChannelsInput!) { channels(input: $input) { id name displayName service type isDisconnected } }", { input: { organizationId: o.id } })).channels)
    if (c.service === network && (insta || c.type === "page") && /wocult/i.test(`${c.name} ${c.displayName}`)) found.push({ ...c, organizationId: o.id });
  need(found.length === 1, found.length ? `Buffer has more than one Wocult ${what}, so nothing was posted.` : insta ? "Instagram is not connected in Buffer yet. Connect the Wocult Instagram account there, then try again." : "Buffer has no LinkedIn page called Wocult. Connect the company page, not a personal profile.");
  need(!found[0].isDisconnected, `Buffer has lost its connection to the Wocult ${what}. Reconnect it in Buffer, then try again.`);
  return found[0];
}

async function upload(env, page, url, filename) {
  const r = await fetch("https://uploads.buffer.com/uploads/url", { method: "POST", headers: { ...auth(env), Prefer: "wait=30" }, body: JSON.stringify({ url, metadata: { filename, organizationId: page.organizationId } }) });
  const d = await r.json().catch(() => ({}));
  need(r.ok && d.id, `Buffer could not take the artwork (${r.status}). ${String(d.error || "").slice(0, 160)}`);
  let status = d.status;
  for (const wait of [4, 8, 12]) {
    if (status === "ready") break;
    await scheduler.wait(wait * 1000);
    status = (await gql(env, "query($input: AssetsInput!) { assets(input: $input) { edges { node { id status } } } }", { input: { organizationId: page.organizationId, ids: [d.id] } })).assets.edges[0]?.node.status;
  }
  need(status === "ready", "Buffer did not finish taking the artwork. Try again in a few minutes.");
  return d.id;
}

// Everything before "sending" can fail safely. After it, the post may be out, so the caller must not retry by itself.
export async function sendPost(env, network, { text, urls, format, title, alt, firstComment, tags }, sending) {
  const marks = network === "linkedin" && tags?.length ? annotations(text, tags) : null;
  const insta = network === "instagram", page = await wocultPage(env, network), pdf = !insta && format === "carousel", ids = await Promise.all(urls.map((u, n) => upload(env, page, u, pdf ? "wocult.pdf" : `wocult-${n + 1}.jpg`)));
  // On Instagram a carousel is an ordinary post with several pictures, in order.
  const assets = insta ? ids.map((id, n) => ({ image: { id, metadata: { altText: ids.length > 1 ? `Slide ${n + 1} of ${ids.length}. ${alt}` : alt } } })) : [pdf ? { document: { id: ids[0], title } } : { image: { id: ids[0] } }];
  const metadata = insta ? { instagram: { type: "post", shouldShareToFeed: true } } : env.BUFFER_FIRST_COMMENT === "on" || marks ? { linkedin: { ...(env.BUFFER_FIRST_COMMENT === "on" && { firstComment }), ...(marks && { annotations: marks }) } } : null;
  const input = { channelId: page.id, schedulingType: "automatic", mode: "shareNow", text, assets, ...(metadata && { metadata }) };
  await sending();
  const r = (await gql(env, "mutation($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }", { input })).createPost;
  if (r.__typename !== "PostActionSuccess") throw Object.assign(new ToolError(`Buffer did not accept the post: ${r.message || "no reason given"}`), { refused: r.__typename !== "UnexpectedError" });
  return r.post.id;
}

// Saves the words and tags as a draft in Buffer, so an editor can see that the tags sit on the right names. A draft is never posted by itself.
export async function saveDraft(env, { text, tags }) {
  const page = await wocultPage(env), input = { channelId: page.id, schedulingType: "automatic", mode: "addToQueue", saveToDraft: true, text, assets: [], metadata: { linkedin: { annotations: annotations(text, tags) } } };
  const r = (await gql(env, "mutation($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }", { input })).createPost;
  need(r.__typename === "PostActionSuccess", `Buffer did not save the draft: ${r.message || "no reason given"}`);
  return r.post;
}
export const postState = async (env, id) => (await gql(env, "query($input: PostInput!) { post(input: $input) { status externalLink error { message } } }", { input: { id } })).post;

// What the page's latest posts did. Reading only.
export const postResults = async (env, page, first) => (await gql(env, "query($first: Int, $input: PostsInput!) { posts(first: $first, input: $input) { edges { node { id text dueAt metrics { type name value unit } metricsUpdatedAt } } } }", { first, input: { organizationId: page.organizationId, filter: { status: ["sent"], channelIds: [page.id] } } })).posts.edges.map((e) => e.node);
