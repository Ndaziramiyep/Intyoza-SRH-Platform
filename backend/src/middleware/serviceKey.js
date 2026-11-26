import crypto from 'node:crypto';
import { config } from '../config.js';

/** Constant-time comparison of two strings (false when the lengths differ). */
export function keysMatch(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || !expected) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * For routes only the deployed AI service calls (/api/v1/ai-data/...). Never a user login:
 * the X-API-Key header must equal AI_SERVICE_KEY. Without AI_SERVICE_KEY the routes answer 503.
 */
export function requireServiceKey(req, res, next) {
  const expected = config.aiServiceKey;
  if (!expected) {
    return res.status(503).json({
      error: { code: 'SERVICE_KEY_NOT_SET', message: 'AI_SERVICE_KEY is not set on the server', requestId: req.id },
    });
  }
  if (!keysMatch(req.get('x-api-key'), expected)) {
    return res.status(401).json({
      error: { code: 'INVALID_SERVICE_KEY', message: 'A valid X-API-Key header is required', requestId: req.id },
    });
  }
  next();
}
