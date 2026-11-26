import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';
import { AGE_BANDS, GENDERS } from '../lib/audience.js';
import { normalizeRwandaPhone } from '../lib/phone.js';
import { ALIAS_RE, isAliasTaken, generateUniqueAlias } from '../lib/alias.js';
import { validatePassword, hashPassword } from './password.service.js';
import bcrypt from 'bcryptjs';

// USER is the learner role. HEALTH_REVIEWER and TRANSLATOR work on Learning Hub lessons.
export const ROLES = ['USER', 'MODERATOR', 'ADMIN', 'HEALTH_REVIEWER', 'TRANSLATOR'];
const LANGUAGES = ['EN', 'RW'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NAME_MAX = 100;
const DISTRICT_MAX = 100;

const USER_FIELDS = { id: true, email: true, alias: true, role: true, updatedAt: true };

// What an admin sees in the user list (no private name or phone)
const LIST_FIELDS = {
  id: true,
  email: true,
  alias: true,
  ageBand: true,
  gender: true,
  district: true,
  language: true,
  role: true,
  disabledAt: true,
  createdAt: true,
  _count: { select: { posts: true, comments: true, aiSessions: true, proReferrals: true } },
};

const notFound = () => httpError(404, 'NOT_FOUND', 'User not found');

/** A user as the admin sees it: secrets removed, plus whether they can log in with a password or Google. */
export function adminView(user) {
  if (!user) return null;
  // eslint-disable-next-line no-unused-vars
  const { passwordHash, googleId, oauthId, ...rest } = user;
  return { ...rest, hasPassword: Boolean(passwordHash), hasGoogleLogin: Boolean(googleId) };
}

async function findUser(userId) {
  if (!isUuid(userId)) throw notFound();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound();
  return user;
}

/** Active admins other than this user. The platform must always keep at least one. */
export async function otherActiveAdmins(userId) {
  return prisma.user.count({ where: { role: 'ADMIN', disabledAt: null, NOT: { id: userId } } });
}

/**
 * Checks the profile fields an admin sent and returns the database update. Only sent fields are changed.
 * fullName / phone / district: null or "" clears them. alias: must stay set.
 */
async function profileData(body = {}, userId = null) {
  const data = {};

  if (body.email !== undefined) {
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    if (!EMAIL_RE.test(email) || email.length > 254) throw httpError(400, 'INVALID_INPUT', 'email must be a valid email address');
    const taken = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' }, ...(userId ? { NOT: { id: userId } } : {}) },
      select: { id: true },
    });
    if (taken) throw httpError(409, 'EMAIL_IN_USE', 'Email already in use');
    data.email = email;
  }

  if (body.alias !== undefined) {
    const alias = typeof body.alias === 'string' ? body.alias.trim() : '';
    if (!ALIAS_RE.test(alias)) throw httpError(400, 'INVALID_ALIAS', 'alias must be 3–30 characters: letters, numbers or _');
    if (await isAliasTaken(prisma, alias, userId)) throw httpError(409, 'ALIAS_IN_USE', 'Username already taken');
    data.alias = alias;
  }

  const blank = (v) => v === null || (typeof v === 'string' && v.trim() === '');

  if (body.fullName !== undefined) {
    if (blank(body.fullName)) data.fullName = null;
    else if (typeof body.fullName !== 'string' || body.fullName.trim().length > NAME_MAX) {
      throw httpError(400, 'INVALID_INPUT', `fullName must be text of at most ${NAME_MAX} characters`);
    } else data.fullName = body.fullName.trim();
  }

  if (body.phone !== undefined) {
    if (blank(body.phone)) data.phone = null;
    else {
      const phone = normalizeRwandaPhone(body.phone);
      if (!phone) throw httpError(400, 'INVALID_PHONE', 'phone must be 07XXXXXXXX or +2507XXXXXXXX');
      data.phone = phone;
    }
  }

  if (body.district !== undefined) {
    if (blank(body.district)) data.district = null;
    else if (typeof body.district !== 'string' || body.district.trim().length > DISTRICT_MAX) {
      throw httpError(400, 'INVALID_INPUT', `district must be text of at most ${DISTRICT_MAX} characters`);
    } else data.district = body.district.trim();
  }

  for (const [field, allowed] of [['ageBand', AGE_BANDS], ['gender', GENDERS], ['language', LANGUAGES]]) {
    if (body[field] !== undefined) {
      if (!allowed.includes(body[field])) throw httpError(400, 'INVALID_INPUT', `${field} must be one of ${allowed.join(', ')}`);
      data[field] = body[field];
    }
  }
  return data;
}

// --- List and view ---

/** Search and filter users. status: active | suspended. */
export async function listUsers({ q, role, ageBand, gender, district, status, skip, take } = {}) {
  const where = {};
  if (q) {
    where.OR = [{ email: { contains: q, mode: 'insensitive' } }, { alias: { contains: q, mode: 'insensitive' } }];
  }
  if (role !== undefined) {
    if (!ROLES.includes(role)) throw httpError(400, 'INVALID_INPUT', `role must be one of ${ROLES.join(', ')}`);
    where.role = role;
  }
  if (ageBand !== undefined) {
    if (!AGE_BANDS.includes(ageBand)) throw httpError(400, 'INVALID_INPUT', `ageBand must be one of ${AGE_BANDS.join(', ')}`);
    where.ageBand = ageBand;
  }
  if (gender !== undefined) {
    if (!GENDERS.includes(gender)) throw httpError(400, 'INVALID_INPUT', `gender must be one of ${GENDERS.join(', ')}`);
    where.gender = gender;
  }
  if (district) where.district = { equals: district, mode: 'insensitive' };
  if (status !== undefined) {
    if (!['active', 'suspended'].includes(status)) throw httpError(400, 'INVALID_INPUT', 'status must be active or suspended');
    where.disabledAt = status === 'active' ? null : { not: null };
  }

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({ where, select: LIST_FIELDS, orderBy: { createdAt: 'desc' }, skip, take }),
    prisma.user.count({ where }),
  ]);
  return { users, total };
}

/** One user, with private fields (fullName, phone), consents and activity counts. */
export async function getUserDetail(userId) {
  await findUser(userId);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      consents: { orderBy: { grantedAt: 'desc' } },
      _count: {
        select: {
          posts: true,
          comments: true,
          reports: true,
          aiSessions: true,
          proReferrals: true,
          mythSubmissions: true,
          articleProgress: true,
          enrollments: true,
          certificates: true,
        },
      },
    },
  });
  return adminView(user);
}

// --- Create and edit ---

/** Creates an account, e.g. a moderator. Body: { email, password, role?, alias?, ageBand?, gender?, district?, language?, fullName?, phone? } */
export async function createUser(body = {}) {
  if (body.email === undefined) throw httpError(400, 'INVALID_INPUT', 'email is required');
  validatePassword(body.password, 'password');
  const role = body.role ?? 'USER';
  if (!ROLES.includes(role)) throw httpError(400, 'INVALID_INPUT', `role must be one of ${ROLES.join(', ')}`);

  const data = await profileData(body);
  const user = await prisma.user.create({
    data: {
      ...data,
      alias: data.alias ?? (await generateUniqueAlias(prisma)),
      role,
      passwordHash: await hashPassword(body.password),
    },
  });
  return adminView(user);
}

/** Edits another user's profile. Role, password and status have their own endpoints. */
export async function updateUser(actor, userId, body = {}) {
  await findUser(userId);
  for (const field of ['role', 'password', 'passwordHash', 'disabledAt']) {
    if (body[field] !== undefined) throw httpError(400, 'INVALID_INPUT', `${field} cannot be changed here`);
  }
  const data = await profileData(body, userId);
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return adminView(await prisma.user.update({ where: { id: userId }, data }));
}

/**
 * Gives a user a new role. `actor` is the admin making the change.
 * An admin cannot change their own role, so the platform never loses its last admin by mistake.
 * The new role applies on the user's next request (auth reads the role from the database).
 */
export async function setUserRole(actor, userId, role) {
  if (!isUuid(userId)) throw httpError(400, 'INVALID_INPUT', 'id must be a valid user id');
  if (!ROLES.includes(role)) throw httpError(400, 'INVALID_INPUT', `role must be one of ${ROLES.join(', ')}`);
  if (actor.id === userId) throw httpError(409, 'CANNOT_CHANGE_OWN_ROLE', 'You cannot change your own role');

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw httpError(404, 'NOT_FOUND', 'User not found');

  return prisma.user.update({ where: { id: userId }, data: { role }, select: USER_FIELDS });
}

/** Suspends (true) or unsuspends (false) an account. A suspended user cannot log in or use the API. */
export async function setUserStatus(actor, userId, suspended) {
  if (typeof suspended !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'suspended must be true or false');
  if (actor.id === userId) throw httpError(409, 'USE_ADMIN_ME', 'You cannot suspend your own account');
  const user = await findUser(userId);
  if (suspended && user.disabledAt) return adminView(user);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { disabledAt: suspended ? new Date() : null },
  });
  return adminView(updated);
}

/** Deletes another user and everything that belongs to them (posts, comments, progress, referrals...). */
export async function deleteUser(actor, userId) {
  if (actor.id === userId) throw httpError(409, 'USE_ADMIN_ME', 'To delete your own account use DELETE /admin/me');
  await findUser(userId);
  await prisma.user.delete({ where: { id: userId } });
}

// --- The admin's own account ---

/**
 * Edits the admin's own profile. Changing the email needs currentPassword when the account has a password.
 */
export async function updateOwnProfile(user, body = {}) {
  for (const field of ['role', 'password', 'passwordHash', 'disabledAt']) {
    if (body[field] !== undefined) throw httpError(400, 'INVALID_INPUT', `${field} cannot be changed here`);
  }
  const { currentPassword, ...fields } = body;
  if (fields.email !== undefined && fields.email !== user.email && user.passwordHash) {
    if (typeof currentPassword !== 'string' || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
      throw httpError(401, 'INVALID_CREDENTIALS', 'currentPassword is required to change your email');
    }
  }
  const data = await profileData(fields, user.id);
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return adminView(await prisma.user.update({ where: { id: user.id }, data }));
}

/**
 * Deletes the admin's own account. Needs { password } (or { confirm: "DELETE" } for a Google-only account).
 * Refused when they are the last active admin.
 */
export async function deleteOwnAccount(user, { password, confirm } = {}) {
  if (user.passwordHash) {
    if (typeof password !== 'string' || !(await bcrypt.compare(password, user.passwordHash))) {
      throw httpError(401, 'INVALID_CREDENTIALS', 'password is wrong');
    }
  } else if (confirm !== 'DELETE') {
    throw httpError(400, 'INVALID_INPUT', 'Send { "confirm": "DELETE" } to delete an account without a password');
  }
  if (user.role === 'ADMIN' && (await otherActiveAdmins(user.id)) === 0) {
    throw httpError(409, 'LAST_ADMIN', 'You are the only admin. Make another user ADMIN before deleting your account');
  }
  await prisma.user.delete({ where: { id: user.id } });
}
