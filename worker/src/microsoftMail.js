const sender = 'studio@wocult.com';
// The editorial desk writes to people outside Wocult from here. Exchange lets this app into these two mailboxes only.
const deskSender = 'desk@wocult.com';
const knownCodes = new Set([
  'invalid_client', 'invalid_scope', 'invalid_request', 'unauthorized_client', 'invalid_grant',
  'ErrorAccessDenied', 'Authorization_RequestDenied', 'InvalidAuthenticationToken',
  'ErrorSendAsDenied', 'ErrorInvalidRecipients', 'ErrorMailboxNotEnabledForRESTAPI',
  'Request_ResourceNotFound', 'TooManyRequests', 'ErrorQuotaExceeded',
]);

// Use local messages. Microsoft error descriptions may echo sensitive input.
const messages = {
  invalid_client: 'Microsoft rejected the application credentials.',
  invalid_scope: 'Microsoft rejected the requested scope.',
  ErrorAccessDenied: 'Microsoft denied access.',
  Authorization_RequestDenied: 'Microsoft denied the request.',
  ErrorSendAsDenied: 'Microsoft denied sending as this mailbox.',
  ErrorInvalidRecipients: 'Microsoft rejected the recipient.',
  InvalidAuthenticationToken: 'Microsoft rejected the access token.',
  network_error: 'No HTTP response was received from Microsoft.',
  missing_configuration: 'Microsoft mail configuration is incomplete.',
  invalid_sender: 'The configured sender is not allowed.',
  invalid_recipient: 'The recipient is invalid.',
  missing_token: 'Microsoft did not return a usable access token.',
  internal_error: 'The Worker could not complete the Microsoft request.',
};

class MailFailure extends Error {
  constructor(diagnostic) {
    super(diagnostic.message);
    this.diagnostic = diagnostic;
  }
}

export function safeMailDiagnostic(error, stage = 'send') {
  if (error instanceof MailFailure) return error.diagnostic;
  return { stage, status: 0, code: 'internal_error', message: messages.internal_error };
}

function failure(stage, status, code, response, data, excluded = []) {
  const message = messages[code] ?? (stage === 'token'
    ? 'Microsoft rejected the token request.' : 'Microsoft did not confirm acceptance of the message.');
  const diagnostic = { stage, status, code, message };
  // Preserve only canonical Microsoft correlation IDs, never raw headers or error text.
  const inner = data?.error?.innerError ?? data?.error?.innererror;
  for (const key of ['request-id', 'client-request-id']) {
    const id = response?.headers?.get(key) ?? inner?.[key];
    if (typeof id !== 'string' || excluded.some(value => value?.toLowerCase() === id.toLowerCase())) continue;
    if (/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) diagnostic[key] = id;
  }
  throw new MailFailure(diagnostic);
}

async function readJson(response) {
  try { return await response.json(); } catch { return null; }
}

const tokenHostname = 'login.microsoftonline.com';
const scope = 'https://graph.microsoft.com/.default';
const grantType = 'client_credentials';
const guid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

async function post(stage, url, headers, body, expected, excluded, onRejection) {
  let response;
  try {
    // Never follow a redirect or retry an ambiguous send.
    response = await fetch(url, { method: 'POST', redirect: 'manual', headers, body });
  } catch {
    failure(stage, 0, 'network_error');
  }
  // A Graph 202 is complete at the headers. Only the OAuth caller reads a success body.
  if (response.status === expected) return response;
  const data = await readJson(response);
  onRejection?.(data);
  const code = data?.error?.code ?? data?.error;
  failure(stage, response.status, knownCodes.has(code) ? code : 'unexpected_response', response, data, excluded);
}

export async function getMicrosoftToken(env, onRejection) {
  const MS_TENANT_ID = env.MS_TENANT_ID?.trim();
  const MS_CLIENT_ID = env.MS_CLIENT_ID?.trim();
  const MS_CLIENT_SECRET = env.MS_CLIENT_SECRET?.trim();
  if (!MS_TENANT_ID || !MS_CLIENT_ID || !MS_CLIENT_SECRET) failure('token', 0, 'missing_configuration');
  const excluded = [MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET];
  const response = await post('token',
    `https://${tokenHostname}/${encodeURIComponent(MS_TENANT_ID)}/oauth2/v2.0/token`,
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    new URLSearchParams({
      client_id: MS_CLIENT_ID, client_secret: MS_CLIENT_SECRET,
      scope, grant_type: grantType,
    }).toString(), 200, excluded, onRejection);
  const data = await readJson(response);
  if (typeof data?.access_token !== 'string' || !data.access_token.trim()) failure('token', 200, 'missing_token', response, null, excluded);
  return data.access_token;
}

// Temporary Admin diagnostic. Reconstruct descriptions from fixed phrases only.
// Entra descriptions can quote submitted values, even on invalid_request.
function safeTokenError(data, env, authorization) {
  const result = {};
  if (!data || typeof data !== 'object') return result;
  const excluded = new Set([...Object.values(env), authorization.replace(/^Bearer\s+/i, ''), data.access_token]
    .filter(value => typeof value === 'string').map(value => value.trim().toLowerCase()));
  const safe = value => !excluded.has(String(value).toLowerCase());
  if (['invalid_request', 'invalid_client', 'invalid_grant', 'invalid_scope', 'unauthorized_client',
    'unsupported_grant_type', 'temporarily_unavailable', 'server_error', 'interaction_required',
    'access_denied', 'invalid_resource', 'invalid_tenant'].includes(data.error) && safe(data.error)) {
    result.error = data.error;
  }
  if (Array.isArray(data.error_codes)) {
    result.error_codes = data.error_codes.filter(n => Number.isInteger(n) && n > 0 && n < 1e10 && safe(n)).slice(0,10);
  }
  for (const key of ['trace_id','correlation_id']) {
    if (typeof data[key] === 'string' && guid.test(data[key]) && safe(data[key])) result[key] = data[key];
  }
  if (typeof data.timestamp === 'string' && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d{1,7})?Z$/.test(data.timestamp)
      && safe(data.timestamp)) result.timestamp = data.timestamp;
  if (typeof data.error_description === 'string') {
    const description = data.error_description;
    const code = description.match(/\bAADSTS(\d{4,10})\b/i);
    if (code && safe(code[0]) && safe(code[1])) result.aadsts = code[0].toUpperCase();
    const parameter = description.match(/(?:parameter|field)\s*:?\s*['"]?(client_id|client_secret|grant_type|scope|client_assertion)\b/i)?.[1]?.toLowerCase();
    const reasons = {
      AADSTS900144: 'Missing required request body parameter.',
      AADSTS90002: 'Tenant not found.',
      AADSTS700016: 'Application not found in this tenant.',
      AADSTS7000215: 'Invalid client secret.',
      AADSTS7000222: 'Client secret expired.',
      AADSTS7000218: 'Client credential required.',
      AADSTS70011: 'Invalid scope.',
      AADSTS1002012: 'Invalid scope for client credentials.',
      AADSTS900023: 'Invalid tenant identifier.',
      AADSTS9002313: 'Malformed or invalid request.',
    };
    const reason = reasons[result.aadsts] ?? messages[result.error] ?? 'Microsoft rejected the token request.';
    result.error_description = parameter ? reason + ' Parameter: ' + parameter + '.' : reason;
  }
  return result;
}

export async function diagnoseMicrosoftToken(env, authorization) {
  const tenant = env.MS_TENANT_ID ?? '';
  const client = env.MS_CLIENT_ID ?? '';
  const secret = env.MS_CLIENT_SECRET ?? '';
  const checks = {
    tenantIdLength: tenant.length, clientIdLength: client.length, clientSecretLength: secret.length,
    tenantIdTrimChanged: tenant !== tenant.trim(), clientIdTrimChanged: client !== client.trim(),
    clientSecretTrimChanged: secret !== secret.trim(),
    tenantIdIsGuid: guid.test(tenant.trim()), clientIdIsGuid: guid.test(client.trim()),
    tokenHostname, scope, grantType,
  };
  let details = {};
  try {
    await getMicrosoftToken(env, data => { details = safeTokenError(data, env, authorization); });
    return { success: true, body: { status: 200, checks } };
  } catch (error) {
    const { status } = safeMailDiagnostic(error, 'token');
    return { success: false, body: { status, checks, ...details } };
  }
}

export function validRecipient(to) {
  return typeof to === 'string' && to.length <= 254 && to.split('@')[0].length <= 64
    && /^[a-z0-9_+%-]+(?:\.[a-z0-9_+%-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(to);
}

export async function sendMicrosoftMail(env, { to, subject, html }) {
  if (env.MS_SENDER_EMAIL?.trim() !== sender) failure('send', 0, 'invalid_sender');
  if (!validRecipient(to)) failure('send', 0, 'invalid_recipient');
  let token;
  try {
    token = await getMicrosoftToken(env);
  } catch (error) {
    throw new MailFailure(safeMailDiagnostic(error, 'token'));
  }
  await post('send', `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`,
    { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    JSON.stringify({ message: {
      subject, body: { contentType: 'HTML', content: html },
      toRecipients: [{ emailAddress: { address: to } }],
    } }), 202, [token, env.MS_CLIENT_SECRET.trim()]);
}

// From desk@wocult.com to one to three people. No copies. Plain text, or HTML that carries only our logo for the signature.
export async function sendDeskMail(env, { to, subject, text, html, logo }) {
  if (!Array.isArray(to) || !to.length || to.length > 3 || !to.every(validRecipient)) failure('send', 0, 'invalid_recipient');
  let token;
  try {
    token = await getMicrosoftToken(env);
  } catch (error) {
    throw new MailFailure(safeMailDiagnostic(error, 'token'));
  }
  await post('send', `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(deskSender)}/sendMail`,
    { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    JSON.stringify({ message: {
      subject, body: html ? { contentType: 'HTML', content: html } : { contentType: 'Text', content: text },
      ...(html && logo && { attachments: [{ '@odata.type': '#microsoft.graph.fileAttachment', name: 'wocult.png', contentType: 'image/png', contentBytes: logo, contentId: 'wocult-logo', isInline: true }] }),
      toRecipients: to.map(address => ({ emailAddress: { address } })),
    }, saveToSentItems: true }), 202, [token, env.MS_CLIENT_SECRET.trim()]);
}
