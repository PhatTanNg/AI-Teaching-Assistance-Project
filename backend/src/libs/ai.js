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
