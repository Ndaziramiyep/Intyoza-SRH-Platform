import { prisma } from '../lib/db.js';
import { signAccessToken } from '../lib/jwt.js';
import bcrypt from 'bcryptjs';
import { normalizeRwandaPhone } from '../lib/phone.js';
import { ALIAS_RE, isAliasTaken, generateUniqueAlias } from '../lib/alias.js';

const ALLOWED_LANGUAGES = ['EN', 'RW'];
const ALLOWED_AGE_BANDS = ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'];
const ALLOWED_GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];

// SECURITY FIX: Strip sensitive fields before sending to the client
export function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, googleId, oauthId, ...safeUser } = user;
  return safeUser;
}

export async function registerUser({ email, password, ageBand, gender, district, language }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    const err = new Error('Email already in use');
    err.status = 409;
    err.code = 'EMAIL_IN_USE';
    throw err;
  }
  
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      alias: await generateUniqueAlias(prisma), // random nickname, the user can change it later
      language: ALLOWED_LANGUAGES.includes(language) ? language : 'EN',
      ageBand: ALLOWED_AGE_BANDS.includes(ageBand) ? ageBand : 'UNKNOWN',
      gender: ALLOWED_GENDERS.includes(gender) ? gender : 'PREFER_NOT_TO_SAY',
      district: district || null,
    },
  });
  
  const token = signAccessToken(user);
  return { user: sanitizeUser(user), token };
}

export async function loginUser(email, password) {
  const user = await prisma.user.findUnique({ where: { email } });
  
  if (!user || !user.passwordHash) {
    const err = new Error('Invalid email or password');
    err.status = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  }
  
  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    const err = new Error('Invalid email or password');
    err.status = 401;
    err.code = 'INVALID_CREDENTIALS';
    throw err;
  }

  // Checked after the password, so the answer does not reveal which accounts exist.
  if (user.disabledAt) {
    const err = new Error('This account is suspended');
    err.status = 403;
    err.code = 'ACCOUNT_SUSPENDED';
    throw err;
  }

  // With mustChangePassword the token only works for changing the password (see middleware/auth.js).
  const token = signAccessToken(user);
  return { user: sanitizeUser(user), token };
}

const MAX_NAME_LENGTH = 100;

function isCleared(value) {
  return value === null || (typeof value === 'string' && value.trim() === '');
}

// fullName and phone are optional: omitted = unchanged, null or "" = cleared, otherwise validated and saved.
// They are private: only returned to the user themself (and to professionals for a requested call back).
export async function updateProfile(userId, { fullName, phone, alias, ageBand, gender, district, language }) {
  const privateUpdate = {};

  if (isCleared(fullName)) {
    privateUpdate.fullName = null;
  } else if (fullName !== undefined) {
    if (typeof fullName !== 'string' || fullName.trim().length > MAX_NAME_LENGTH) {
      const err = new Error(`fullName must be text of at most ${MAX_NAME_LENGTH} characters`);
      err.status = 400;
      err.code = 'INVALID_INPUT';
      throw err;
    }
    privateUpdate.fullName = fullName.trim();
  }

  if (isCleared(phone)) {
    privateUpdate.phone = null;
  } else if (phone !== undefined) {
    const normalized = normalizeRwandaPhone(phone);
    if (!normalized) {
      const err = new Error('phone must be 07XXXXXXXX or +2507XXXXXXXX');
      err.status = 400;
      err.code = 'INVALID_PHONE';
      throw err;
    }
    privateUpdate.phone = normalized;
  }

  // alias (nickname): omitted, null or "" = unchanged (every user keeps one). Otherwise 3–30 letters, numbers or _.
  const aliasUpdate = {};
  if (typeof alias === 'string' && alias.trim() !== '') {
    const trimmed = alias.trim();
    if (!ALIAS_RE.test(trimmed)) {
      const err = new Error('alias must be 3–30 characters: letters, numbers or _');
      err.status = 400;
      err.code = 'INVALID_ALIAS';
      throw err;
    }
    if (await isAliasTaken(prisma, trimmed, userId)) {
      const err = new Error('Username already taken');
      err.status = 409;
      err.code = 'ALIAS_IN_USE';
      throw err;
    }
    aliasUpdate.alias = trimmed;
  } else if (alias !== undefined && alias !== null && typeof alias !== 'string') {
    const err = new Error('alias must be text');
    err.status = 400;
    err.code = 'INVALID_ALIAS';
    throw err;
  }
  
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...privateUpdate,
      ...aliasUpdate,
      ...(ALLOWED_AGE_BANDS.includes(ageBand) ? { ageBand } : {}),
      ...(ALLOWED_GENDERS.includes(gender) ? { gender } : {}),
      ...(ALLOWED_LANGUAGES.includes(language) ? { language } : {}),
      ...(district ? { district } : {}),
    },
  });
  
  return sanitizeUser(updated);
}