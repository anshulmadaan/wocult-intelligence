// Decides who may use /generate, and what they may ask for.
export const AI_MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 3000;
const WRITING = ['generation', 'scratch', 'refine', 'existingDraft'];
const ALLOWED = {
  staff: [...WRITING, 'interviewQuestions', 'interviewAnswers', 'news_brief', 'memory'],
  guest_writer: WRITING,
  interview: ['interviewAnswers'],
};
const MAX_CHARS = { staff: 400000, guest_writer: 400000, interview: 120000 };
const INTERVIEW_KEY = /^INT-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

function denied(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function identifyAiCaller(request, body, { verifyToken, staffRole, readDoc }) {
  const bearer = (request.headers.get('Authorization') || '').match(/^Bearer\s+(.+)$/i)?.[1] || '';
  if (bearer) {
    const claims = await verifyToken(bearer).catch(() => null);
    if (!claims?.uid) throw denied(401, 'Your session has expired. Please sign in again.');
    if (await staffRole(claims)) return { kind: 'staff', id: claims.uid };
    const writer = await readDoc('guest_writers', claims.uid);
    if (claims.email_verified === true && writer?.status === 'approved') return { kind: 'guest_writer', id: claims.uid };
    throw denied(403, 'Your account does not have access to Wocult AI.');
  }
  // Interview guests have no account. Their link's key works until they give final approval.
  const key = typeof body.interviewKey === 'string' ? body.interviewKey : '';
  if (INTERVIEW_KEY.test(key)) {
    const session = await readDoc('interview_sessions', key);
    if (session && session.archived !== true && !['final', 'published'].includes(session.status)) return { kind: 'interview', id: key };
    throw denied(403, 'This interview is closed, so answers can no longer be refined.');
  }
  throw denied(401, 'Please sign in to use Wocult AI.');
}

// Builds the request from scratch, so nothing unexpected reaches Anthropic.
export function buildAiRequest(caller, body) {
  const briefType = body.briefType || 'generation';
  if (!ALLOWED[caller.kind].includes(briefType)) throw denied(403, 'That AI request is not available to you.');
  const valid = Array.isArray(body.messages) && body.messages.length > 0 && body.messages.length <= 200
    && body.messages.every((m) => ['user', 'assistant'].includes(m?.role) && (typeof m.content === 'string'
      || (Array.isArray(m.content) && m.content.every((b) => b?.type === 'text' && typeof b.text === 'string'))));
  if (!valid) throw denied(400, 'The AI request was not valid.');
  const messages = body.messages.map(({ role, content }) => ({
    role, content: typeof content === 'string' ? content : content.map(({ text }) => ({ type: 'text', text })),
  }));
  if (JSON.stringify(messages).length > MAX_CHARS[caller.kind]) throw denied(413, 'That is too long for Wocult AI. Please shorten it and try again.');
  const asked = Number(body.max_tokens);
  const payload = { model: AI_MODEL, max_tokens: Number.isInteger(asked) && asked > 0 ? Math.min(asked, MAX_TOKENS) : MAX_TOKENS, messages };
  const wantsSearch = Array.isArray(body.tools) && body.tools.some((t) => t?.name === 'web_search');
  if (wantsSearch && caller.kind !== 'interview') payload.tools = [{ type: 'web_search_20250305', name: 'web_search' }];
  return { briefType, payload };
}

export async function checkAiRate(env, caller) {
  const limiter = caller.kind === 'interview' ? env.AI_INTERVIEW_LIMITER : env.AI_LIMITER;
  if (!limiter) return;
  const { success } = await limiter.limit({ key: `${caller.kind}:${caller.id}` });
  if (!success) throw denied(429, 'Too many AI requests in a minute. Please wait and try again.');
}
