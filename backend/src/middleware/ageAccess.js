import { getAccess } from '../lib/audience.js';

/**
 * Blocks a whole app section when the user's age level may not use it (set by admins).
 * Put it after authRequired / authOptional, so req.user is known. Sets req.access for the route.
 */
export function requireSection(section) {
  return async (req, res, next) => {
    try {
      const access = await getAccess(req.user);
      req.access = access;
      if (!access.sections.includes(section)) {
        return res.status(403).json({
          error: { code: 'AGE_RESTRICTED', message: 'This section is not available for your age group', requestId: req.id },
        });
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
