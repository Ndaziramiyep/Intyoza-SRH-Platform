/** Wraps an async route handler so a thrown error goes to the error handler. */
export const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Per-route roles for staff routes (ADMIN, HEALTH_REVIEWER, TRANSLATOR…). Answers 403 for any other role.
 * Use after authRequired.
 */
export function allow(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Insufficient permissions', requestId: req.id } });
    }
    next();
  };
}
