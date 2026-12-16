// Public demo protection: slow down password guessing and cap AI calls per
// user per day so one account cannot use up the AI provider's quota.
import { rateLimit } from 'express-rate-limit';

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: () => Number(process.env.AUTH_RATE_LIMIT) || 100,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Too many attempts, please try again later.' },
});

export const aiLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  limit: () => Number(process.env.AI_DAILY_LIMIT) || 200,
  keyGenerator: (req) => String(req.userId),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Daily AI limit reached for this demo. Please come back tomorrow.', message: 'Daily AI limit reached.' },
});
