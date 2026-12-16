// One place for the AI provider settings. Defaults to OpenAI; any
// OpenAI-compatible API (for example Groq's free tier) works by setting
// AI_BASE_URL, AI_API_KEY, AI_MODEL and AI_TRANSCRIBE_MODEL.
const OPENAI_BASE = 'https://api.openai.com/v1';

export const aiBaseUrl = () => (process.env.AI_BASE_URL || OPENAI_BASE).replace(/\/+$/, '');
export const aiKey = () => process.env.AI_API_KEY || process.env.OPENAI_API_KEY;
export const aiModel = () => process.env.AI_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini';
export const transcribeModel = () => process.env.AI_TRANSCRIBE_MODEL || 'whisper-1';
export const chatUrl = () => `${aiBaseUrl()}/chat/completions`;
export const transcribeUrl = () => `${aiBaseUrl()}/audio/transcriptions`;
export const isOpenAI = () => aiBaseUrl() === OPENAI_BASE;

// Reasoning models (gpt-oss) spend part of max_tokens on hidden reasoning, so
// keep that short and leave extra room for the actual answer.
export const chatBody = (body) =>
  /gpt-oss/.test(body.model)
    ? { ...body, reasoning_effort: 'low', ...(body.max_tokens ? { max_tokens: body.max_tokens + 1000 } : {}) }
    : body;

// What a user may see. The provider's own text can include account ids, so it
// only goes to the server log.
export const publicAiError = (status) => {
  if (status === 429) return 'The AI service is busy (free-tier rate limit). Please try again in a minute.';
  if (status === 413) return 'This text is too long for the AI service.';
  return `The AI service returned an error (${status}). Please try again.`;
};

const MAX_WAIT_SECONDS = 20;

// fetch() for AI calls: waits and retries on 429, and replaces error bodies
// with a safe message in the usual { error: { message } } shape.
export const aiFetch = async (url, options, { retries = 2 } = {}) => {
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, options);
    if (res.ok) return res;

    const detail = await res.text().catch(() => '');
    console.warn(`[AI] ${res.status} from provider: ${detail.slice(0, 500)}`);

    const wait = Number(res.headers.get('retry-after') ?? 5);
    if (res.status === 429 && attempt < retries && wait <= MAX_WAIT_SECONDS) {
      await new Promise((resolve) => setTimeout(resolve, (wait + 0.5) * 1000));
      continue;
    }

    return new Response(JSON.stringify({ error: { message: publicAiError(res.status) } }), {
      status: res.status,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
