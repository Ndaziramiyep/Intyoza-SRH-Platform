import { prisma } from './db.js';

// Fields that must never be written to the audit log
const SECRET_FIELDS = new Set(['password', 'passwordHash', 'currentPassword', 'newPassword', 'temporaryPassword', 'token', 'tokenHash']);

function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_FIELDS.has(key))
        .map(([key, v]) => [key, clean(v)]),
    );
  }
  return value;
}

/**
 * Records an admin change: who (req.user), what (action, e.g. "user.update"), on what (targetType + targetId),
 * and the fields sent (`changes`, passwords removed). A failure to log never fails the admin's request.
 * Pass `adminId: null` when the admin's own account was just deleted.
 */
export async function logAdminAction(req, { action, targetType, targetId = null, changes = null, adminId }) {
  try {
    await prisma.adminAction.create({
      data: {
        adminId: adminId !== undefined ? adminId : req.user?.id || null,
        action,
        targetType,
        targetId: targetId ? String(targetId) : null,
        changes: changes ? clean(changes) : undefined,
      },
    });
  } catch (err) {
    req.log?.error?.({ err, action, targetType, targetId }, 'Could not write the admin audit log');
  }
}
