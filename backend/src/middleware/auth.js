import { verifyAccessToken } from '../lib/jwt.js';
import { prisma } from '../lib/db.js';

// While an admin-set temporary password is active, only these requests are allowed (to change it).
const PASSWORD_CHANGE_ROUTES = [
  ['GET', '/api/v1/auth/me'],
  ['PATCH', '/api/v1/auth/password'],
  ['PATCH', '/api/v1/admin/me/password'],
];

/**
 * Finds the user behind a Bearer token and checks the account can still be used.
 * Returns { user } or { error: { status, code, message } }.
 */
export async function userFromToken(token) {
  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return { error: { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required' } };
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) return { error: { status: 401, code: 'UNAUTHORIZED', message: 'Authentication required' } };

  // Password changed, reset or removed after this token was made: the old session is over.
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    return { error: { status: 401, code: 'SESSION_EXPIRED', message: 'Your password was changed. Please log in again' } };
  }
  if (user.disabledAt) {
    return { error: { status: 403, code: 'ACCOUNT_SUSPENDED', message: 'This account is suspended' } };
  }
  return { user };
}

function mustChangePasswordFirst(req, user) {
  if (!user.mustChangePassword) return false;
  const path = req.originalUrl.split('?')[0].replace(/\/$/, '');
  return !PASSWORD_CHANGE_ROUTES.some(([method, route]) => method === req.method && route === path);
}

// STRICT: Blocks the request if no valid token is provided
export async function authRequired(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');

    if (scheme !== 'Bearer' || !token) {
      return res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Authentication required', requestId: req.id },
      });
    }

    const { user, error } = await userFromToken(token);
    if (error) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message, requestId: req.id } });
    }
    if (mustChangePasswordFirst(req, user)) {
      return res.status(403).json({
        error: {
          code: 'PASSWORD_CHANGE_REQUIRED',
          message: 'Please change your temporary password first (PATCH /api/v1/auth/password)',
          requestId: req.id,
        },
      });
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// OPTIONAL: Attaches user if token exists, but allows guests if it doesn't
export async function authOptional(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');

    if (scheme === 'Bearer' && token) {
      const { user } = await userFromToken(token);
      // Suspended, logged-out or temporary-password accounts are treated as guests here.
      if (user && !user.mustChangePassword) req.user = user;
    }
    next();
  } catch {
    // If token is invalid, just proceed as a guest
    next();
  }
}
