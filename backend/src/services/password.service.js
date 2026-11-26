import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../lib/db.js';
import { config } from '../config.js';
import { logger } from '../lib/logger.js';
import { signAccessToken } from '../lib/jwt.js';
import { httpError, isUuid } from '../lib/httpError.js';
import { sendMail, passwordResetEmail, passwordChangedEmail } from '../lib/mailer.js';

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // bcrypt only reads the first 72 bytes
const RESET_MINUTES = 30;
const RESETS_PER_HOUR = 3;

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

export function validatePassword(password, field = 'newPassword') {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN || Buffer.byteLength(password) > PASSWORD_MAX) {
    throw httpError(400, 'INVALID_PASSWORD', `${field} must be ${PASSWORD_MIN} to ${PASSWORD_MAX} characters`);
  }
}

export const hashPassword = (password) => bcrypt.hash(password, 12);

async function checkCurrentPassword(user, currentPassword) {
  if (typeof currentPassword !== 'string' || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw httpError(401, 'INVALID_CREDENTIALS', 'currentPassword is wrong');
  }
}

/** Tells the user their password changed, so they notice if it was not them. Never fails the request. */
async function notifyChanged(user) {
  try {
    const mail = passwordChangedEmail(user.language);
    await sendMail({ to: user.email, ...mail });
  } catch (err) {
    logger.warn({ err, userId: user.id }, 'Could not send the "password changed" email');
  }
}

async function findUserByEmail(email) {
  if (typeof email !== 'string' || !email.trim()) return null;
  const clean = email.trim();
  return (
    (await prisma.user.findUnique({ where: { email: clean } })) ||
    prisma.user.findFirst({ where: { email: { equals: clean, mode: 'insensitive' } } })
  );
}

/**
 * Creates a reset link for this user and emails it. Returns false when the hourly limit is reached.
 * `createdById` is the admin who sent it, if any.
 */
async function createAndSendReset(user, createdById = null) {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const recent = await prisma.passwordReset.count({ where: { userId: user.id, createdAt: { gte: since } } });
  if (recent >= RESETS_PER_HOUR) return false;

  const token = randomBytes(32).toString('base64url');
  await prisma.passwordReset.create({
    data: {
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + RESET_MINUTES * 60 * 1000),
      createdById,
    },
  });

  const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({ to: user.email, ...passwordResetEmail(user.language, link, RESET_MINUTES) });
  return true;
}

// --- Anyone ---

/**
 * "Forgot password". Always ends the same way, whether the email exists or not,
 * so nobody can use it to find out who has an account.
 */
export async function requestPasswordReset(email) {
  const user = await findUserByEmail(email);
  if (!user || user.disabledAt) return;
  try {
    await createAndSendReset(user);
  } catch (err) {
    // Not shown to the caller (it would reveal the account exists); logged for the team.
    logger.error({ err, userId: user.id }, 'Password reset email failed');
  }
}

async function findOpenReset(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
  const reset = await prisma.passwordReset.findUnique({ where: { tokenHash: sha256(token) }, include: { user: true } });
  if (!reset || reset.usedAt || reset.expiresAt < new Date() || reset.user.disabledAt) return null;
  return reset;
}

const invalidLink = () => httpError(400, 'INVALID_RESET_LINK', 'This reset link is invalid or has expired. Please ask for a new one');

/** For the reset page: is the link still usable? */
export async function checkResetToken(token) {
  const reset = await findOpenReset(token);
  if (!reset) throw invalidLink();
  return { valid: true, expiresAt: reset.expiresAt };
}

/** Sets the new password from a reset link. All old sessions end; the user logs in again. */
export async function resetPassword(token, newPassword) {
  validatePassword(newPassword);
  const reset = await findOpenReset(token);
  if (!reset) throw invalidLink();

  const now = new Date();
  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: reset.userId },
      data: { passwordHash, passwordChangedAt: now, mustChangePassword: false },
    }),
    // This link and any other open link for the user stop working.
    prisma.passwordReset.updateMany({ where: { userId: reset.userId, usedAt: null }, data: { usedAt: now } }),
  ]);
  await notifyChanged(reset.user);
}

// --- The signed-in user, on their own account ---

/**
 * Changes the user's password. A Google-only account (no password yet) can set one without currentPassword.
 * Other sessions are logged out; the returned token keeps this one going.
 */
export async function changeOwnPassword(user, { currentPassword, newPassword } = {}) {
  validatePassword(newPassword);
  if (user.passwordHash) await checkCurrentPassword(user, currentPassword);

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(newPassword), passwordChangedAt: new Date(), mustChangePassword: false },
  });
  await notifyChanged(updated);
  return { token: signAccessToken(updated) };
}

/** Removes the user's password so they only log in with Google. Refused if they have no Google login. */
export async function removeOwnPassword(user, { currentPassword } = {}) {
  if (!user.passwordHash) throw httpError(409, 'NO_PASSWORD', 'This account has no password');
  await checkCurrentPassword(user, currentPassword);
  if (!user.googleId) {
    throw httpError(409, 'NO_OTHER_LOGIN', 'Link a Google login first: without a password or Google you could not log in');
  }

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: null, passwordChangedAt: new Date(), mustChangePassword: false },
  });
  await notifyChanged(updated);
  return { token: signAccessToken(updated) };
}

// --- Admin, on another user's account ---

async function findOtherUser(actor, userId) {
  if (!isUuid(userId)) throw httpError(404, 'NOT_FOUND', 'User not found');
  if (actor.id === userId) {
    throw httpError(409, 'USE_ADMIN_ME', 'For your own account use /admin/me/password or /auth/forgot-password');
  }
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw httpError(404, 'NOT_FOUND', 'User not found');
  return user;
}

/** Emails the user a reset link (same link as "forgot password"). */
export async function adminSendReset(actor, userId) {
  const user = await findOtherUser(actor, userId);
  if (user.disabledAt) throw httpError(409, 'ACCOUNT_SUSPENDED', 'Unsuspend the account before sending a reset link');
  const sent = await createAndSendReset(user, actor.id);
  if (!sent) throw httpError(429, 'TOO_MANY_REQUESTS', `At most ${RESETS_PER_HOUR} reset links per hour for one user`);
}

/** Sets a temporary password; the user must change it at their next login. Old sessions end. */
export async function adminSetTemporaryPassword(actor, userId, temporaryPassword) {
  validatePassword(temporaryPassword, 'temporaryPassword');
  const user = await findOtherUser(actor, userId);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(temporaryPassword), passwordChangedAt: new Date(), mustChangePassword: true },
  });
  await notifyChanged(updated);
}

/** Removes the user's password and logs them out. They log in again with Google or "forgot password". */
export async function adminRemovePassword(actor, userId) {
  const user = await findOtherUser(actor, userId);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash: null, passwordChangedAt: new Date(), mustChangePassword: false },
  });
  await notifyChanged(updated);
}
