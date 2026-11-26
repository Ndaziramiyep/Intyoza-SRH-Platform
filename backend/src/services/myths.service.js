import { prisma } from '../lib/db.js';
import { audienceWhere, validateAudience } from '../lib/audience.js';
import { isUuid } from '../lib/httpError.js';

const LANGUAGES = ['EN', 'RW'];
const VERDICTS = ['TRUE', 'FALSE', 'PARTLY_TRUE'];
const STATUSES = ['PENDING', 'ANSWERED'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MYTH_MIN = 5;
const MYTH_MAX = 1000;
const RESPONSE_MAX = 5000;

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

/** Myths this user may see (by the myth's age and gender tags). */
export async function getMyths({ language, access } = {}) {
  const where = { ...audienceWhere(access) };
  if (language) where.language = language;

  return prisma.myth.findMany({
    where,
    orderBy: { id: 'asc' },
  });
}

// --- Myths sent in by users ---

/** What the person who sent the myth sees: their question and the admin's answer, never who answered. */
const OWN_FIELDS = {
  id: true,
  mythText: true,
  language: true,
  status: true,
  verdict: true,
  response: true,
  respondedAt: true,
  createdAt: true,
};

export async function submitMyth(userId, { mythText, language } = {}) {
  const text = typeof mythText === 'string' ? mythText.trim() : '';
  if (text.length < MYTH_MIN || text.length > MYTH_MAX) {
    throw httpError(400, 'INVALID_INPUT', `mythText must be between ${MYTH_MIN} and ${MYTH_MAX} characters`);
  }
  if (language !== undefined && !LANGUAGES.includes(language)) {
    throw httpError(400, 'INVALID_INPUT', `language must be one of ${LANGUAGES.join(', ')}`);
  }

  return prisma.mythSubmission.create({
    data: { userId, mythText: text, ...(language ? { language } : {}) },
    select: OWN_FIELDS,
  });
}

export async function getMySubmissions(userId) {
  return prisma.mythSubmission.findMany({
    where: { userId },
    select: OWN_FIELDS,
    orderBy: { createdAt: 'desc' },
  });
}

// --- Admin ---

export async function listSubmissions({ status } = {}) {
  if (status !== undefined && !STATUSES.includes(status)) {
    throw httpError(400, 'INVALID_INPUT', `status must be one of ${STATUSES.join(', ')}`);
  }
  return prisma.mythSubmission.findMany({
    where: status ? { status } : {},
    include: {
      user: { select: { id: true, email: true, alias: true } },
      respondedBy: { select: { id: true, email: true, alias: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

/** Answers a myth (or changes an earlier answer). */
export async function answerSubmission(id, adminId, { verdict, response } = {}) {
  if (!VERDICTS.includes(verdict)) {
    throw httpError(400, 'INVALID_INPUT', `verdict must be one of ${VERDICTS.join(', ')}`);
  }
  const text = typeof response === 'string' ? response.trim() : '';
  if (!text || text.length > RESPONSE_MAX) {
    throw httpError(400, 'INVALID_INPUT', `response is required and must be at most ${RESPONSE_MAX} characters`);
  }
  if (!UUID_RE.test(String(id))) throw httpError(404, 'NOT_FOUND', 'Myth submission not found');

  const existing = await prisma.mythSubmission.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw httpError(404, 'NOT_FOUND', 'Myth submission not found');

  return prisma.mythSubmission.update({
    where: { id },
    data: { verdict, response: text, status: 'ANSWERED', respondedById: adminId, respondedAt: new Date() },
    include: {
      user: { select: { id: true, email: true, alias: true } },
      respondedBy: { select: { id: true, email: true, alias: true } },
    },
  });
}

// --- Admin: myths ---

const MYTH_TEXT_MAX = 1000;
const FACT_MAX = 10000;
const SOURCES_MAX = 20;

const mythNotFound = () => httpError(404, 'NOT_FOUND', 'Myth not found');

/** Checks the myth fields an admin sent. `partial` = update (only sent fields). */
function mythData(body = {}, { partial = false } = {}) {
  const data = {};
  if (body.language !== undefined || !partial) {
    if (!LANGUAGES.includes(body.language)) throw httpError(400, 'INVALID_INPUT', `language must be one of ${LANGUAGES.join(', ')}`);
    data.language = body.language;
  }
  for (const [field, max] of [['mythText', MYTH_TEXT_MAX], ['factText', FACT_MAX]]) {
    if (body[field] !== undefined || !partial) {
      const text = typeof body[field] === 'string' ? body[field].trim() : '';
      if (!text || text.length > max) throw httpError(400, 'INVALID_INPUT', `${field} is required and must be at most ${max} characters`);
      data[field] = text;
    }
  }
  if (body.sources !== undefined || !partial) {
    const sources = body.sources ?? [];
    if (!Array.isArray(sources) || sources.length > SOURCES_MAX || !sources.every((s) => typeof s === 'string' && s.trim())) {
      throw httpError(400, 'INVALID_INPUT', `sources must be a list of at most ${SOURCES_MAX} non-empty texts`);
    }
    data.sources = sources.map((s) => s.trim());
  }
  Object.assign(data, validateAudience(body));
  return data;
}

export async function listMythsAdmin({ language, q, ageGroup, gender, skip, take } = {}) {
  const where = {};
  if (language) {
    if (!LANGUAGES.includes(language)) throw httpError(400, 'INVALID_INPUT', `language must be one of ${LANGUAGES.join(', ')}`);
    where.language = language;
  }
  if (q) where.OR = [{ mythText: { contains: q, mode: 'insensitive' } }, { factText: { contains: q, mode: 'insensitive' } }];
  if (ageGroup) where.ageGroups = { has: ageGroup };
  if (gender) where.genders = { has: gender };
  const [myths, total] = await prisma.$transaction([
    prisma.myth.findMany({
      where,
      include: { user: { select: { id: true, alias: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.myth.count({ where }),
  ]);
  return { myths, total };
}

export async function getMythAdmin(id) {
  if (!isUuid(id)) throw mythNotFound();
  const myth = await prisma.myth.findUnique({ where: { id }, include: { user: { select: { id: true, alias: true } } } });
  if (!myth) throw mythNotFound();
  return myth;
}

/** `adminId` is saved as the myth's author. */
export async function createMyth(body, adminId) {
  return prisma.myth.create({ data: { ...mythData(body), userId: adminId } });
}

export async function updateMyth(id, body) {
  await getMythAdmin(id);
  const data = mythData(body, { partial: true });
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return prisma.myth.update({ where: { id }, data });
}

export async function deleteMyth(id) {
  await getMythAdmin(id);
  await prisma.myth.delete({ where: { id } });
}

// --- Admin: submissions ---

async function findSubmission(id) {
  if (!isUuid(id)) throw httpError(404, 'NOT_FOUND', 'Myth submission not found');
  const submission = await prisma.mythSubmission.findUnique({ where: { id } });
  if (!submission) throw httpError(404, 'NOT_FOUND', 'Myth submission not found');
  return submission;
}

export async function deleteSubmission(id) {
  await findSubmission(id);
  await prisma.mythSubmission.delete({ where: { id } });
}

/**
 * Turns an answered submission into a public myth. The fact is the admin's answer unless `factText` is sent;
 * the user who sent it is not named on the public myth.
 */
export async function publishSubmission(id, adminId, body = {}) {
  const submission = await findSubmission(id);
  if (submission.status !== 'ANSWERED') {
    throw httpError(409, 'NOT_ANSWERED', 'Answer the submission first (PATCH /admin/myths/submissions/:id)');
  }
  return createMyth(
    {
      language: body.language ?? submission.language,
      mythText: body.mythText ?? submission.mythText,
      factText: body.factText ?? submission.response,
      sources: body.sources ?? [],
      ageGroups: body.ageGroups,
      genders: body.genders,
    },
    adminId,
  );
}
