/**
 * Simple per-IP limit kept in memory: at most `max` requests per `windowMs` for this route.
 * Good enough for one server instance (Render); a shared store would be needed with several instances.
 */
export function rateLimit({ windowMs, max, name }) {
  const hits = new Map(); // ip -> { count, resetAt }

  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 10_000) {
      for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
    }

    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({
        error: { code: 'TOO_MANY_REQUESTS', message: `Too many ${name} requests. Please try again later`, requestId: req.id },
      });
    }
    next();
  };
}
