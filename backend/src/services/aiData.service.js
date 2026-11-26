import { Prisma } from '@prisma/client';
import { prisma } from '../lib/db.js';
import { httpError, isUuid, paging } from '../lib/httpError.js';
import { getHealth, reload } from '../lib/ai/aiService.js';
import { uploadMedia, deleteMedia } from '../lib/cloudinary.js';

// AI data management (patrick01.md section 4): approved questions and their phrasings, unanswered questions,
// trusted documents and the data version. The deployed AI service downloads the published data.
//
// Edit rule (decision 1, "draft with snapshot"): editing a PUBLISHED question puts it back to DRAFT and keeps its
// last published text in `publishedSnapshot`. The export keeps serving that text until the next Publish.

const LANGUAGES = ['EN', 'RW'];
const SPLITS = ['TRAIN', 'TEST'];
const CONTENT_STATUSES = ['DRAFT', 'PUBLISHED'];
const REVIEW_STATUSES = ['NEW', 'ADDED_AS_QUESTION', 'ADDED_AS_PHRASING', 'ALREADY_ANSWERED', 'IGNORED'];
const CODE_RE = /^[A-Z0-9][A-Z0-9_-]{0,29}$/;
const TOPIC_MAX = 100;
const QUESTION_MAX = 1000;
const ANSWER_MAX = 10_000;
const SOURCE_MAX = 500;
const SOURCES_MAX = 20;
const PHRASING_MAX = 1000;
const NOTES_MAX = 2000;

const VERSION_ID = 1;
// The fields the AI service gets for each question (and that the snapshot keeps)
const PUBLISHED_FIELDS = ['code', 'topic', 'questionEn', 'questionRw', 'answerEn', 'answerRw', 'sources'];

const notFound = (what) => httpError(404, 'NOT_FOUND', `${what} not found`);

function text(value, field, max, { required = false } = {}) {
  if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) {
    if (required) throw httpError(400, 'INVALID_INPUT', `${field} is required`);
    return null;
  }
  if (typeof value !== 'string' || value.length > max) throw httpError(400, 'INVALID_INPUT', `${field} must be text of at most ${max} characters`);
  return value.trim();
}

function oneOf(value, field, allowed) {
  if (!allowed.includes(value)) throw httpError(400, 'INVALID_INPUT', `${field} must be one of ${allowed.join(', ')}`);
  return value;
}

function sourcesList(value) {
  if (!Array.isArray(value) || value.length > SOURCES_MAX || !value.every((s) => typeof s === 'string' && s.trim() && s.length <= SOURCE_MAX)) {
    throw httpError(400, 'INVALID_INPUT', `sources must be a list of at most ${SOURCES_MAX} texts of at most ${SOURCE_MAX} characters`);
  }
  return [...new Set(value.map((s) => s.trim()))];
}

/** Checks the question fields sent. On create, code, topic, questionEn and answerEn are required. */
function questionData(body = {}, { create = false } = {}) {
  const data = {};
  if (body.code !== undefined || create) {
    const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!CODE_RE.test(code)) throw httpError(400, 'INVALID_INPUT', 'code is required: letters, numbers, - or _ (e.g. FP012), at most 30 characters');
    data.code = code;
  }
  if (body.topic !== undefined || create) data.topic = text(body.topic, 'topic', TOPIC_MAX, { required: true });
  if (body.questionEn !== undefined || create) data.questionEn = text(body.questionEn, 'questionEn', QUESTION_MAX, { required: true });
  if (body.answerEn !== undefined || create) data.answerEn = text(body.answerEn, 'answerEn', ANSWER_MAX, { required: true });
  if (body.questionRw !== undefined) data.questionRw = text(body.questionRw, 'questionRw', QUESTION_MAX);
  if (body.answerRw !== undefined) data.answerRw = text(body.answerRw, 'answerRw', ANSWER_MAX);
  if (body.sources !== undefined) data.sources = sourcesList(body.sources ?? []);
  else if (create) data.sources = [];
  return data;
}

async function assertCodeFree(code, exceptId) {
  if (!code) return;
  const taken = await prisma.aiQuestion.findFirst({ where: { code, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
  if (taken) throw httpError(409, 'CODE_IN_USE', `A question with code ${code} already exists`);
}

async function findQuestion(id) {
  if (!isUuid(id)) throw notFound('Question');
  const question = await prisma.aiQuestion.findUnique({
    where: { id },
    include: { phrasings: { orderBy: { createdAt: 'asc' } } },
  });
  if (!question) throw notFound('Question');
  return question;
}

const presentQuestion = ({ publishedSnapshot, ...q }) => ({ ...q, hasUnpublishedChanges: q.status === 'DRAFT' && publishedSnapshot !== null });

// --- Questions ---

/** ?q= (searches code, question and answer text), ?topic=, ?status=; optional ?page=&limit=. */
export async function listQuestions(query = {}) {
  const where = {};
  if (query.status !== undefined) where.status = oneOf(query.status, 'status', CONTENT_STATUSES);
  if (query.topic) where.topic = { equals: String(query.topic), mode: 'insensitive' };
  if (query.q) {
    const q = String(query.q).slice(0, 200);
    where.OR = ['code', 'questionEn', 'questionRw', 'answerEn', 'answerRw'].map((field) => ({ [field]: { contains: q, mode: 'insensitive' } }));
  }
  const usePaging = query.page !== undefined || query.limit !== undefined;
  const { page, limit, skip, take } = paging(query, 50);
  const [rows, total] = await Promise.all([
    prisma.aiQuestion.findMany({
      where,
      orderBy: [{ topic: 'asc' }, { code: 'asc' }],
      include: { _count: { select: { phrasings: true } } },
      ...(usePaging ? { skip, take } : {}),
    }),
    prisma.aiQuestion.count({ where }),
  ]);
  const questions = rows.map(({ _count, ...q }) => ({ ...presentQuestion(q), phrasingsCount: _count.phrasings }));
  return usePaging ? { questions, total, page, limit } : { questions, total };
}

export async function getQuestion(id) {
  return presentQuestion(await findQuestion(id));
}

/** Starts as DRAFT: the AI service only gets it after the next Publish. */
export async function createQuestion(body = {}, userId) {
  const data = questionData(body, { create: true });
  await assertCodeFree(data.code);
  const question = await prisma.aiQuestion.create({ data: { ...data, status: 'DRAFT', updatedById: userId || null } });
  return getQuestion(question.id);
}

/**
 * Edits a question. A PUBLISHED question goes back to DRAFT; its published text is kept in publishedSnapshot
 * (and still exported) until the next Publish.
 */
export async function updateQuestion(id, body = {}, userId) {
  const existing = await findQuestion(id);
  if (body.status !== undefined) throw httpError(400, 'INVALID_INPUT', 'Use POST /admin/ai/publish to publish');
  const data = questionData(body);
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  await assertCodeFree(data.code, id);

  const changed = Object.entries(data).some(([key, value]) => JSON.stringify(existing[key]) !== JSON.stringify(value));
  if (!changed) return presentQuestion(existing);

  const update = { ...data, updatedById: userId || null };
  if (existing.status === 'PUBLISHED') {
    update.status = 'DRAFT';
    update.publishedSnapshot = Object.fromEntries(PUBLISHED_FIELDS.map((key) => [key, existing[key]]));
  }
  await prisma.aiQuestion.update({ where: { id }, data: update });
  return getQuestion(id);
}

/** Deletes the question and its phrasings. Unanswered questions linked to it keep their status, without the link. */
export async function deleteQuestion(id) {
  await findQuestion(id);
  await prisma.aiQuestion.delete({ where: { id } });
}

// --- Phrasings ---

/** Body: { text, language: EN | RW, split?: TRAIN | TEST } */
export async function addPhrasing(questionId, body = {}) {
  await findQuestion(questionId);
  const phrasing = await prisma.aiPhrasing.create({
    data: {
      questionId,
      text: text(body.text, 'text', PHRASING_MAX, { required: true }),
      language: oneOf(body.language, 'language', LANGUAGES),
      split: body.split === undefined ? 'TRAIN' : oneOf(body.split, 'split', SPLITS),
    },
  });
  return phrasing;
}

export async function deletePhrasing(id) {
  if (!isUuid(id)) throw notFound('Phrasing');
  const phrasing = await prisma.aiPhrasing.findUnique({ where: { id }, select: { id: true } });
  if (!phrasing) throw notFound('Phrasing');
  await prisma.aiPhrasing.delete({ where: { id } });
}

// --- Unanswered questions ---

/** ?status= (default NEW), most asked first; optional ?page=&limit=. Never shows who asked. */
export async function listUnanswered(query = {}) {
  const status = query.status === undefined ? 'NEW' : query.status === 'ALL' ? null : oneOf(query.status, 'status', REVIEW_STATUSES);
  const where = status ? { status } : {};
  const { page, limit, skip, take } = paging(query, 50);
  const [items, total] = await Promise.all([
    prisma.aiUnanswered.findMany({
      where,
      orderBy: [{ timesAsked: 'desc' }, { lastAsked: 'desc' }],
      include: { linkedQuestion: { select: { id: true, code: true, questionEn: true } } },
      skip,
      take,
    }),
    prisma.aiUnanswered.count({ where }),
  ]);
  return { items, total, page, limit };
}

/**
 * Body: { status, linkedQuestionId?, reviewerNotes? }.
 * ADDED_AS_QUESTION and ADDED_AS_PHRASING need linkedQuestionId. The reviewer is saved.
 */
export async function reviewUnanswered(id, body = {}, userId) {
  if (!isUuid(id)) throw notFound('Unanswered question');
  const item = await prisma.aiUnanswered.findUnique({ where: { id }, select: { id: true } });
  if (!item) throw notFound('Unanswered question');

  const status = oneOf(body.status, 'status', REVIEW_STATUSES);
  const data = { status, reviewedById: userId || null };

  if (body.linkedQuestionId !== undefined && body.linkedQuestionId !== null) {
    if (!isUuid(body.linkedQuestionId)) throw httpError(400, 'INVALID_INPUT', 'linkedQuestionId must be the id of a question');
    const question = await prisma.aiQuestion.findUnique({ where: { id: body.linkedQuestionId }, select: { id: true } });
    if (!question) throw httpError(400, 'INVALID_INPUT', 'linkedQuestionId does not match any question');
    data.linkedQuestionId = body.linkedQuestionId;
  } else if (body.linkedQuestionId === null) {
    data.linkedQuestionId = null;
  }
  if (['ADDED_AS_QUESTION', 'ADDED_AS_PHRASING'].includes(status) && !data.linkedQuestionId) {
    throw httpError(400, 'INVALID_INPUT', `${status} needs linkedQuestionId (the question it was added to)`);
  }
  if (body.reviewerNotes !== undefined) data.reviewerNotes = text(body.reviewerNotes, 'reviewerNotes', NOTES_MAX);

  return prisma.aiUnanswered.update({
    where: { id },
    data,
    include: { linkedQuestion: { select: { id: true, code: true, questionEn: true } } },
  });
}

// --- Version, status, publish ---

export async function getVersion() {
  const row = await prisma.aiDataVersion.findUnique({ where: { id: VERSION_ID } });
  return row || { id: VERSION_ID, version: 0, publishedAt: null, publishedById: null };
}

/** The AI service's /health (or reachable: false) and the backend's data, for the admin dashboard. */
export async function getStatus() {
  const [ai, data, drafts, published, unansweredNew, documents] = await Promise.all([
    getHealth(),
    getVersion(),
    prisma.aiQuestion.count({ where: { status: 'DRAFT' } }),
    prisma.aiQuestion.count({ where: { status: 'PUBLISHED' } }),
    prisma.aiUnanswered.count({ where: { status: 'NEW' } }),
    prisma.aiDocument.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const loadedVersion = loadedVersionOf(ai);
  return {
    ai,
    backend: {
      version: data.version,
      publishedAt: data.publishedAt,
      questions: { draft: drafts, published },
      unansweredNew,
      documents: Object.fromEntries(documents.map((d) => [d.status, d._count._all])),
    },
    loadedVersion,
    inSync: loadedVersion === null ? null : loadedVersion === data.version,
    lastSync,
  };
}

/**
 * Every DRAFT question becomes PUBLISHED and the data version goes up by 1 (one transaction).
 * Then the AI service is asked to reload. The publish is saved even if the reload fails.
 */
export async function publish(userId, { reloadImpl = reload } = {}) {
  const { count, row } = await prisma.$transaction(async (tx) => {
    const { count } = await tx.aiQuestion.updateMany({
      where: { status: 'DRAFT' },
      data: { status: 'PUBLISHED', publishedSnapshot: Prisma.DbNull },
    });
    const row = await tx.aiDataVersion.upsert({
      where: { id: VERSION_ID },
      create: { id: VERSION_ID, version: 1, publishedAt: new Date(), publishedById: userId || null },
      update: { version: { increment: 1 }, publishedAt: new Date(), publishedById: userId || null },
    });
    return { count, row };
  });
  const reloadResult = await reloadImpl({ version: row.version });
  return { version: row.version, publishedAt: row.publishedAt, published: count, reload: reloadResult };
}

/** The data version the AI service says it has loaded (in its /health), or null when it does not say. */
export function loadedVersionOf(health) {
  const value = health?.health?.dataVersion ?? health?.health?.data_version;
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

/** Admin "Reload now": asks the AI service to download the export again (no new version). */
export async function reloadNow({ reloadImpl = reload } = {}) {
  const { version } = await getVersion();
  return { version, reload: await reloadImpl({ version }) };
}

/**
 * Safety net for a publish made while the AI service was down or asleep: when the AI service answers and reports an
 * older data version than the backend's, ask it to reload. Never throws.
 * Does nothing when the AI service is unreachable, does not report its version, or nothing was ever published.
 */
export async function syncAiService(options = {}) {
  lastSync = { at: new Date().toISOString(), ...(await runSync(options)) };
  return lastSync;
}

/** Result of the last automatic sync (shown in GET /admin/ai/status). */
let lastSync = null;

async function runSync({ healthImpl = getHealth, reloadImpl = reload } = {}) {
  try {
    const health = await healthImpl();
    if (!health.reachable) return { action: 'none', reason: `unreachable (${health.reason || 'no answer'})` };
    const loaded = loadedVersionOf(health);
    if (loaded === null) return { action: 'none', reason: 'the AI service does not report dataVersion in /health' };
    const { version } = await getVersion();
    if (version === 0) return { action: 'none', reason: 'nothing published yet' };
    if (loaded === version) return { action: 'none', reason: 'in sync', version };
    const result = await reloadImpl({ version });
    return { action: 'reload', from: loaded, to: version, reload: result };
  } catch (err) {
    return { action: 'none', reason: `error: ${err?.message || 'unknown'}` };
  }
}

// --- Export for the AI service ---

/**
 * What the deployed AI service downloads: published questions (with their phrasings) and the documents.
 * A question being edited (DRAFT with a snapshot) is exported with its last published text.
 */
export async function exportData() {
  const [version, rows, documents] = await Promise.all([
    getVersion(),
    prisma.aiQuestion.findMany({
      where: { OR: [{ status: 'PUBLISHED' }, { status: 'DRAFT', publishedSnapshot: { not: Prisma.AnyNull } }] },
      orderBy: { code: 'asc' },
      include: { phrasings: { select: { text: true, language: true, split: true }, orderBy: { createdAt: 'asc' } } },
    }),
    prisma.aiDocument.findMany({
      where: { status: { in: ['UPLOADED', 'INDEXED'] } },
      orderBy: { createdAt: 'asc' },
      select: { id: true, title: true, source: true, sourceUrl: true, language: true, fileUrl: true, status: true, updatedAt: true },
    }),
  ]);
  const questions = rows
    .map((q) => {
      const source = q.status === 'PUBLISHED' ? q : q.publishedSnapshot;
      if (!source || typeof source !== 'object') return null;
      return { ...Object.fromEntries(PUBLISHED_FIELDS.map((key) => [key, source[key] ?? (key === 'sources' ? [] : null)])), phrasings: q.phrasings };
    })
    .filter(Boolean);
  return { version: version.version, publishedAt: version.publishedAt, questions, documents };
}

// --- Unanswered questions sent by the AI service ---

export const UNANSWERED_BATCH_MAX = 500;
const KEY_MAX = 500;
const UNANSWERED_TEXT_MAX = 2000;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function readDay(value, index) {
  if (typeof value !== 'string' || !DAY_RE.test(value)) throw httpError(400, 'INVALID_INPUT', `items[${index}].date must be a day (YYYY-MM-DD)`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw httpError(400, 'INVALID_INPUT', `items[${index}].date is not a real day`);
  }
  return date;
}

/**
 * Body: { items: [{ key, text, language, date }] } (at most 500).
 * New key → new row; known key → timesAsked + 1 and lastAsked = the latest day. Only the day is kept, never a time.
 */
export async function receiveUnanswered(body = {}) {
  const items = body?.items;
  if (!Array.isArray(items) || items.length === 0) throw httpError(400, 'INVALID_INPUT', 'items must be a non-empty list');
  if (items.length > UNANSWERED_BATCH_MAX) throw httpError(413, 'TOO_MANY_ITEMS', `Send at most ${UNANSWERED_BATCH_MAX} items per call`);

  // Group repeated keys within the batch
  const byKey = new Map();
  items.forEach((item, index) => {
    if (!item || typeof item !== 'object') throw httpError(400, 'INVALID_INPUT', `items[${index}] must be an object`);
    const key = typeof item.key === 'string' ? item.key.trim().slice(0, KEY_MAX) : '';
    if (!key) throw httpError(400, 'INVALID_INPUT', `items[${index}].key is required`);
    const itemText = typeof item.text === 'string' ? item.text.trim().slice(0, UNANSWERED_TEXT_MAX) : '';
    if (!itemText) throw httpError(400, 'INVALID_INPUT', `items[${index}].text is required`);
    if (!LANGUAGES.includes(item.language)) throw httpError(400, 'INVALID_INPUT', `items[${index}].language must be EN or RW`);
    const date = readDay(item.date, index);
    const entry = byKey.get(key);
    if (entry) {
      entry.count += 1;
      if (date < entry.first) entry.first = date;
      if (date > entry.last) entry.last = date;
    } else {
      byKey.set(key, { key, text: itemText, language: item.language, count: 1, first: date, last: date });
    }
  });

  const keys = [...byKey.keys()];
  const existing = await prisma.aiUnanswered.findMany({ where: { key: { in: keys } }, select: { key: true, firstAsked: true, lastAsked: true } });
  const known = new Map(existing.map((row) => [row.key, row]));

  const writes = [];
  let created = 0;
  let updated = 0;
  for (const entry of byKey.values()) {
    const row = known.get(entry.key);
    if (row) {
      updated += 1;
      writes.push(
        prisma.aiUnanswered.update({
          where: { key: entry.key },
          data: {
            timesAsked: { increment: entry.count },
            lastAsked: entry.last > row.lastAsked ? entry.last : row.lastAsked,
            firstAsked: entry.first < row.firstAsked ? entry.first : row.firstAsked,
          },
        }),
      );
    } else {
      created += 1;
      writes.push(
        prisma.aiUnanswered.create({
          data: { key: entry.key, text: entry.text, language: entry.language, timesAsked: entry.count, firstAsked: entry.first, lastAsked: entry.last },
        }),
      );
    }
  }
  await prisma.$transaction(writes);
  return { received: items.length, created, updated };
}

/** Deletes unanswered questions not asked again for `days` days (daily job). Returns how many were deleted. */
export async function cleanupUnanswered(days) {
  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  const { count } = await prisma.aiUnanswered.deleteMany({ where: { lastAsked: { lt: cutoff } } });
  return count;
}

// --- Trusted documents (PDF / TXT) the AI service indexes ---

const DOC_STATUSES = ['UPLOADED', 'INDEXED', 'FAILED'];
const DOC_FOLDER = 'intyoza/ai-documents';
const TITLE_MAX = 200;
const DOC_SOURCE_MAX = 200;
const URL_MAX = 1000;

const DOC_SELECT = {
  id: true,
  title: true,
  source: true,
  sourceUrl: true,
  language: true,
  fileUrl: true,
  sizeBytes: true,
  status: true,
  uploadedById: true,
  createdAt: true,
  updatedAt: true,
};

export async function listDocuments({ status } = {}) {
  const where = status !== undefined ? { status: oneOf(status, 'status', DOC_STATUSES) } : {};
  return prisma.aiDocument.findMany({ where, select: DOC_SELECT, orderBy: { createdAt: 'desc' } });
}

/**
 * multipart: file (PDF or TXT), title, source (public source, e.g. "Ministry of Health"), sourceUrl?, language.
 * The file is stored on Cloudinary as a public raw file the AI service can download. Starts as UPLOADED.
 */
export async function createDocument(body = {}, file, userId, { upload = uploadMedia, remove = deleteMedia } = {}) {
  const title = text(body.title, 'title', TITLE_MAX, { required: true });
  const source = text(body.source, 'source', DOC_SOURCE_MAX, { required: true });
  const language = oneOf(body.language, 'language', LANGUAGES);
  let sourceUrl = null;
  if (body.sourceUrl !== undefined && body.sourceUrl !== null && body.sourceUrl !== '') {
    if (typeof body.sourceUrl !== 'string' || !/^https?:\/\/\S+$/.test(body.sourceUrl) || body.sourceUrl.length > URL_MAX) {
      throw httpError(400, 'INVALID_INPUT', 'sourceUrl must be a web link');
    }
    sourceUrl = body.sourceUrl;
  }
  if (!file) throw httpError(400, 'INVALID_FILE', 'Send the PDF or TXT file in the "file" field');

  const stored = await upload(file.path, 'raw', { folder: DOC_FOLDER });
  try {
    return await prisma.aiDocument.create({
      data: {
        title,
        source,
        sourceUrl,
        language,
        fileUrl: stored.url,
        filePublicId: stored.publicId,
        sizeBytes: file.size ?? stored.bytes ?? null,
        status: 'UPLOADED',
        uploadedById: userId || null,
      },
      select: DOC_SELECT,
    });
  } catch (err) {
    await remove(stored.publicId, 'raw');
    throw err;
  }
}

/** Deletes the document and its stored file. */
export async function deleteDocument(id, { remove = deleteMedia } = {}) {
  if (!isUuid(id)) throw notFound('Document');
  const doc = await prisma.aiDocument.findUnique({ where: { id }, select: { id: true, filePublicId: true } });
  if (!doc) throw notFound('Document');
  await prisma.aiDocument.delete({ where: { id } });
  if (doc.filePublicId) await remove(doc.filePublicId, 'raw');
}

/** Set by the AI service after indexing: { status: INDEXED | FAILED }. */
export async function setDocumentStatus(id, body = {}) {
  if (!isUuid(id)) throw notFound('Document');
  const status = oneOf(body?.status, 'status', ['INDEXED', 'FAILED']);
  const doc = await prisma.aiDocument.findUnique({ where: { id }, select: { id: true } });
  if (!doc) throw notFound('Document');
  return prisma.aiDocument.update({ where: { id }, data: { status }, select: { id: true, status: true, updatedAt: true } });
}
