import { b64url, ToolError } from "./lib.js";

const kept = new Map();
// A short-lived Google sign-in for the desk's own login, for the named permissions only.
export async function googleToken(env, scope) {
  const cached = kept.get(scope);
  if (cached && cached.email === env.FIREBASE_CLIENT_EMAIL && cached.exp > Date.now() + 60000) return cached.token;
  if (!env.FIREBASE_CLIENT_EMAIL || !env.FIREBASE_PRIVATE_KEY) throw new ToolError("The Firebase secrets have not been added to this Worker yet.");
  const pem = env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/[^A-Za-z0-9+/=]/g, "");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify({
    iss: env.FIREBASE_CLIENT_EMAIL.trim(), scope,
    aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
  }))}`;
  let key;
  try {
    key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  } catch { throw new ToolError("The Firebase private key could not be read. Paste the whole private_key value again."); }
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new ToolError("Google did not accept the Firebase service account.");
  kept.set(scope, { email: env.FIREBASE_CLIENT_EMAIL, token: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 });
  return data.access_token;
}

const accessToken = (env) => googleToken(env, "https://www.googleapis.com/auth/datastore");

export function encode(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (typeof v._timestamp === "string") return { timestampValue: v._timestamp };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } };
}
export function decode(v) {
  if ("integerValue" in v) return Number(v.integerValue);
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decode);
  if ("mapValue" in v) return decodeFields(v.mapValue.fields);
  if ("nullValue" in v) return null;
  return Object.values(v)[0];
}
const decodeFields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]));
const fromDoc = (d) => ({ ...decodeFields(d.fields), id: d.name.split("/").pop(), _path: d.name.split("/documents/")[1], _version: d.updateTime });

export const safeId = (id) => {
  if (typeof id !== "string" || !id || id.length > 300 || /[\/]/.test(id) || /^\.{1,2}$/.test(id) || /^__.*__$/.test(id)) throw new ToolError("That ID is not valid.");
  return id;
};

export function firestore(env) {
  const base = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
  const api = "https://firestore.googleapis.com/v1/";
  const call = async (url, init = {}) => {
    const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await accessToken(env)}`, "Content-Type": "application/json" } });
    if (res.status === 404) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const status = data.error?.status || data[0]?.error?.status || res.status;
      if (["FAILED_PRECONDITION", "ABORTED", "ALREADY_EXISTS"].includes(status) && url.endsWith(":commit")) throw new ToolError("Someone else changed this item at the same moment, so nothing was saved. Read it again and retry.");
      throw new ToolError(`Firestore refused the request (${status}).`);
    }
    return data;
  };
  return {
    newId: () => crypto.randomUUID().replace(/-/g, "").slice(0, 20),
    async get(...parts) {
      const doc = await call(`${api}${base}/${parts.map((p) => encodeURIComponent(safeId(p))).join("/")}`);
      return doc?.fields ? fromDoc(doc) : null;
    },
    async query({ from, parent = [], where = [], order, limit = 50, select, group = false }) {
      const filters = where.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op, value: encode(value) } }));
      const q = { from: [{ collectionId: from, allDescendants: group }], limit };
      if (filters.length) q.where = filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } };
      if (order) q.orderBy = [{ field: { fieldPath: order[0] }, direction: order[1] || "DESCENDING" }];
      if (select) q.select = { fields: select.map((fieldPath) => ({ fieldPath })) };
      const path = parent.length ? `/${parent.map((p) => encodeURIComponent(safeId(p))).join("/")}` : "";
      const rows = await call(`${api}${base}${path}:runQuery`, { method: "POST", body: JSON.stringify({ structuredQuery: q }) });
      return (rows || []).filter((r) => r.document).map((r) => fromDoc(r.document));
    },
    // Every write in one call succeeds or fails together. `now` lists fields set to the server's time.
    async commit(writes) {
      const body = writes.map((w) => {
        const name = `${base}/${w.path.map(safeId).join("/")}`;
        const currentDocument = w.version ? { updateTime: w.version } : w.create ? { exists: false } : undefined;
        if (w.delete) return { delete: name, ...(currentDocument && { currentDocument }) };
        return {
          update: { name, fields: Object.fromEntries(Object.entries(w.fields || {}).map(([k, v]) => [k, encode(v)])) },
          updateMask: { fieldPaths: Object.keys(w.fields || {}) },
          ...(w.now?.length && { updateTransforms: w.now.map((fieldPath) => ({ fieldPath, setToServerValue: "REQUEST_TIME" })) }),
          ...(currentDocument && { currentDocument })
        };
      });
      const out = await call(`${api}${base}:commit`, { method: "POST", body: JSON.stringify({ writes: body }) });
      return out?.writeResults?.[0]?.updateTime;
    }
  };
}
