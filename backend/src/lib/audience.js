import { prisma } from './db.js';
import { httpError, UUID_RE } from './httpError.js';

// Who may see what. Two levels:
// 1. Whole app sections, per age level (AgeBandPolicy, set in /admin/age-policies).
// 2. Single items (category, article, course, myth, community space) tagged with
//    `ageGroups` and `genders`. Empty list = everyone. Both lists must match.

export const SECTIONS = ['AI_CHAT', 'LEARNING', 'MYTHS', 'COMMUNITY', 'HEALTH_CONNECT', 'PROFESSIONALS'];
export const AGE_BANDS = ['UNKNOWN', 'AGE_10_14', 'AGE_15_19', 'AGE_20_24', 'AGE_25_PLUS'];
export const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'];

const NOTES_MAX = 2000;
const CACHE_MS = 30_000;

let cache = null; // Map ageBand -> policy row
let cachedAt = 0;

async function policies() {
  if (!cache || Date.now() - cachedAt > CACHE_MS) {
    const rows = await prisma.ageBandPolicy.findMany();
    cache = new Map(rows.map((r) => [r.ageBand, r]));
    cachedAt = Date.now();
  }
  return cache;
}

/**
 * What this user may see. Guests and users with no age follow the UNKNOWN level, and have no gender.
 * Staff (any role other than USER) are not restricted, so they can check content.
 * An age level the admin has not set up yet can use every section.
 */
export async function getAccess(user) {
  const ageBand = user?.ageBand || 'UNKNOWN';
  const gender = user?.gender || null;
  if (user && user.role && user.role !== 'USER') {
    return { ageBand, gender, unrestricted: true, sections: [...SECTIONS], hiddenCategoryIds: [] };
  }
  const policy = (await policies()).get(ageBand);
  if (!policy) return { ageBand, gender, unrestricted: false, sections: [...SECTIONS], hiddenCategoryIds: [] };
  return {
    ageBand,
    gender,
    unrestricted: false,
    sections: policy.sections,
    hiddenCategoryIds: policy.hiddenCategoryIds,
  };
}

/** Whether an item tagged with `ageGroups` and `genders` is visible (empty list = everyone). */
export function canSeeAudience(access, item = {}) {
  if (access?.unrestricted) return true;
  const ageBand = access?.ageBand || 'UNKNOWN';
  const gender = access?.gender || null;
  const ageOk = !item.ageGroups?.length || item.ageGroups.includes(ageBand);
  const genderOk = !item.genders?.length || (gender !== null && item.genders.includes(gender));
  return ageOk && genderOk;
}

/** Prisma filter for items with `ageGroups` and `genders` lists that this user may see. */
export function audienceWhere(access) {
  if (!access || access.unrestricted) return {};
  const ageBand = access.ageBand || 'UNKNOWN';
  const gender = access.gender || null;
  return {
    AND: [
      { OR: [{ ageGroups: { isEmpty: true } }, { ageGroups: { has: ageBand } }] },
      { OR: [{ genders: { isEmpty: true } }, ...(gender ? [{ genders: { has: gender } }] : [])] },
    ],
  };
}

/** Old names (age only), kept for existing callers. They now also check gender. */
export function canSeeAgeGroups(access, ageGroups, genders) {
  return canSeeAudience(access, { ageGroups, genders });
}
export const ageGroupsWhere = audienceWhere;

export function ageRestricted() {
  return httpError(403, 'AGE_RESTRICTED', 'This content is not available for you');
}

/**
 * Reads a list sent by an admin. Accepts an array, a JSON array string, or comma-separated text
 * (multipart/form-data sends every value as text). Returns undefined when the value was not sent.
 */
function readList(value, field, allowed) {
  if (value === undefined) return undefined;
  let list = value;
  if (value === null || value === '') list = [];
  else if (typeof value === 'string') {
    const text = value.trim();
    if (text.startsWith('[')) {
      try {
        list = JSON.parse(text);
      } catch {
        throw httpError(400, 'INVALID_INPUT', `${field} must be a list of: ${allowed.join(', ')}`);
      }
    } else {
      list = text.split(',').map((v) => v.trim()).filter(Boolean);
    }
  }
  if (!Array.isArray(list) || !list.every((v) => allowed.includes(v))) {
    throw httpError(400, 'INVALID_INPUT', `${field} must be a list of: ${allowed.join(', ')}`);
  }
  return [...new Set(list)];
}

/** Checks a list of age levels sent by an admin (e.g. a community space's ageGroups). */
export function validateAgeGroups(value) {
  return readList(value ?? null, 'ageGroups', AGE_BANDS);
}

/**
 * Picks `ageGroups` and `genders` from an admin's request body, checked.
 * Only the fields that were sent are returned, so it works for create and for partial updates.
 */
export function validateAudience(body = {}) {
  const data = {};
  const ageGroups = readList(body?.ageGroups, 'ageGroups', AGE_BANDS);
  const genders = readList(body?.genders, 'genders', GENDERS);
  if (ageGroups !== undefined) data.ageGroups = ageGroups;
  if (genders !== undefined) data.genders = genders;
  return data;
}

// --- Admin: section settings per age level ---

/** All five age levels, with the defaults (everything visible) for levels not set up yet. */
export async function listPolicies() {
  const rows = await prisma.ageBandPolicy.findMany();
  const byBand = new Map(rows.map((r) => [r.ageBand, r]));
  return AGE_BANDS.map((ageBand) => {
    const row = byBand.get(ageBand);
    return row
      ? { ...row, configured: true }
      : { ageBand, sections: [...SECTIONS], hiddenCategoryIds: [], notes: null, updatedById: null, updatedAt: null, configured: false };
  });
}

/** Replaces one age level's settings. */
export async function setPolicy(ageBand, body = {}, adminId) {
  const [policy] = await setPolicies([ageBand], body, adminId);
  return policy;
}

/** Gives several age levels the same settings at once (all or nothing). */
export async function setPolicies(ageBands, body = {}, adminId) {
  if (!Array.isArray(ageBands) || !ageBands.length || !ageBands.every((b) => AGE_BANDS.includes(b))) {
    throw httpError(400, 'INVALID_INPUT', `ageBands must be a non-empty list of: ${AGE_BANDS.join(', ')}`);
  }
  const data = await validatePolicyBody(body, adminId);
  const bands = [...new Set(ageBands)];
  const saved = await prisma.$transaction(
    bands.map((ageBand) =>
      prisma.ageBandPolicy.upsert({ where: { ageBand }, create: { ageBand, ...data }, update: data }),
    ),
  );
  cache = null; // apply right away
  return saved.map((policy) => ({ ...policy, configured: true }));
}

async function validatePolicyBody(body, adminId) {
  const { sections, hiddenCategoryIds = [], notes = null } = body || {};

  if (!Array.isArray(sections) || !sections.every((s) => SECTIONS.includes(s))) {
    throw httpError(400, 'INVALID_INPUT', `sections must be a list of: ${SECTIONS.join(', ')}`);
  }
  if (!Array.isArray(hiddenCategoryIds) || !hiddenCategoryIds.every((id) => UUID_RE.test(String(id)))) {
    throw httpError(400, 'INVALID_INPUT', 'hiddenCategoryIds must be a list of category ids');
  }
  if (notes !== null && (typeof notes !== 'string' || notes.length > NOTES_MAX)) {
    throw httpError(400, 'INVALID_INPUT', `notes must be text of at most ${NOTES_MAX} characters`);
  }

  const categoryIds = [...new Set(hiddenCategoryIds)];
  if (categoryIds.length) {
    const found = await prisma.category.count({ where: { id: { in: categoryIds } } });
    if (found !== categoryIds.length) throw httpError(400, 'INVALID_INPUT', 'Some hiddenCategoryIds do not exist');
  }

  return {
    sections: [...new Set(sections)],
    hiddenCategoryIds: categoryIds,
    notes: notes?.trim() || null,
    updatedById: adminId,
  };
}
