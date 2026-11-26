import { prisma } from '../lib/db.js';
import { httpError } from '../lib/httpError.js';
import { findLesson, getLesson, publishCourseIfReady } from './courses.service.js';

// Learning Hub review and publishing (patrick01.md 5.4):
// DRAFT / CHANGES_REQUESTED → (submit) IN_REVIEW → (health reviewer) APPROVED or CHANGES_REQUESTED → (admin) PUBLISHED.
// Publishing saves a numbered ContentVersion snapshot; learners only ever see a published snapshot.

const COMMENT_MAX = 4000;
const REQUIRED_LANGUAGES = ['EN', 'RW'];
const EDITOR = { select: { id: true, alias: true, email: true } };

/** What is missing before a lesson can go to review (EN and RW title and content for its type; quizzes need questions). */
export function lessonProblems(lesson) {
  const problems = [];
  const hasMedia = Boolean(lesson.mediaUrl || lesson.youtubeId);
  if (lesson.type === 'AUDIO' && !lesson.mediaUrl) problems.push('Upload the audio file (POST /admin/media, then mediaId)');
  if (lesson.type === 'VIDEO' && !hasMedia) problems.push('Upload the video file or add a YouTube link');
  for (const language of REQUIRED_LANGUAGES) {
    const t = lesson.translations.find((x) => x.language === language);
    if (!t) {
      problems.push(`Add the ${language} title and text`);
      continue;
    }
    if (lesson.type === 'ARTICLE' && !(Array.isArray(t.body) && t.body.length)) problems.push(`Add the ${language} screens (body)`);
    if (['AUDIO', 'VIDEO'].includes(lesson.type) && !t.transcript) problems.push(`Add the ${language} transcript`);
    if (['QUIZ', 'MYTH_FACT'].includes(lesson.type) && !lesson.quizQuestions.some((q) => q.language === language)) {
      problems.push(`Add at least one ${language} question`);
    }
  }
  return problems;
}

/** DRAFT / CHANGES_REQUESTED → IN_REVIEW, only when complete (else 422 NOT_READY with the list). */
export async function submitLesson(id) {
  const lesson = await findLesson(id);
  if (!['DRAFT', 'CHANGES_REQUESTED'].includes(lesson.status)) {
    throw httpError(409, 'INVALID_STATUS', `Only a DRAFT or CHANGES_REQUESTED lesson can be sent to review (this one is ${lesson.status})`);
  }
  const problems = lessonProblems(lesson);
  if (problems.length) throw httpError(422, 'NOT_READY', 'The lesson is not ready for review', problems);
  await prisma.lesson.update({ where: { id }, data: { status: 'IN_REVIEW' } });
  return getLesson(id);
}

/** Lessons waiting for review, oldest first. `isEdit` = a change to a lesson that is already published. */
export async function listReviews() {
  const lessons = await prisma.lesson.findMany({
    where: { status: 'IN_REVIEW' },
    orderBy: { updatedAt: 'asc' },
    select: {
      id: true,
      type: true,
      minutes: true,
      updatedAt: true,
      publishedVersion: true,
      translations: { select: { language: true, title: true } },
      course: { select: { id: true, slug: true, translations: { where: { language: 'EN' }, select: { title: true } } } },
    },
  });
  return lessons.map((l) => ({ ...l, isEdit: l.publishedVersion !== null }));
}

/** Health reviewer: { decision: APPROVED | CHANGES_REQUESTED, comment } (comment required to send back). */
export async function reviewLesson(id, body = {}, reviewerId) {
  const lesson = await findLesson(id);
  if (lesson.status !== 'IN_REVIEW') throw httpError(409, 'INVALID_STATUS', `Only a lesson IN_REVIEW can be reviewed (this one is ${lesson.status})`);
  const { decision } = body;
  if (!['APPROVED', 'CHANGES_REQUESTED'].includes(decision)) throw httpError(400, 'INVALID_INPUT', 'decision must be APPROVED or CHANGES_REQUESTED');
  let comment = null;
  if (body.comment !== undefined && body.comment !== null && body.comment !== '') {
    if (typeof body.comment !== 'string' || body.comment.length > COMMENT_MAX) throw httpError(400, 'INVALID_INPUT', `comment must be text of at most ${COMMENT_MAX} characters`);
    comment = body.comment.trim();
  }
  if (decision === 'CHANGES_REQUESTED' && !comment) throw httpError(400, 'INVALID_INPUT', 'Say what needs to change (comment)');
  await prisma.$transaction([
    prisma.lessonReview.create({ data: { lessonId: id, reviewerId, decision, comment } }),
    prisma.lesson.update({ where: { id }, data: { status: decision } }),
  ]);
  return getLesson(id);
}

/** Everything learners need from a lesson, as it is now. */
function snapshotOf(lesson) {
  return {
    type: lesson.type,
    minutes: lesson.minutes,
    mediaUrl: lesson.mediaUrl,
    mediaSize: lesson.mediaSize,
    youtubeUrl: lesson.youtubeUrl,
    youtubeId: lesson.youtubeId,
    translations: lesson.translations.map(({ language, title, body, transcript, subtitlesUrl }) => ({ language, title, body, transcript, subtitlesUrl })),
    questions: lesson.quizQuestions.map(({ order, language, question, options, correctIndex, explanation, use }) => ({
      order,
      language,
      question,
      options,
      correctIndex,
      explanation,
      use,
    })),
  };
}

/** Admin: only APPROVED. Saves a numbered snapshot and points learners to it. A ready course is published with it. */
export async function publishLesson(id, editorId) {
  const lesson = await findLesson(id);
  if (lesson.status !== 'APPROVED') throw httpError(409, 'INVALID_STATUS', `Only an APPROVED lesson can be published (this one is ${lesson.status})`);
  const last = await prisma.contentVersion.findFirst({ where: { lessonId: id }, orderBy: { version: 'desc' }, select: { version: true } });
  const version = (last?.version ?? 0) + 1;
  await prisma.$transaction([
    prisma.contentVersion.create({ data: { lessonId: id, version, snapshot: snapshotOf(lesson), editedById: editorId || null } }),
    prisma.lesson.update({ where: { id }, data: { status: 'PUBLISHED', publishedVersion: version } }),
  ]);
  const coursePublished = await publishCourseIfReady(lesson.courseId);
  return { lesson: await getLesson(id), version, coursePublished };
}

/** Version history (who, when), newest first. */
export async function listVersions(id) {
  const lesson = await findLesson(id);
  const versions = await prisma.contentVersion.findMany({
    where: { lessonId: id },
    orderBy: { version: 'desc' },
    select: { version: true, createdAt: true, editedBy: EDITOR },
  });
  return versions.map((v) => ({ ...v, live: v.version === lesson.publishedVersion }));
}

/** Copies a snapshot back as a new DRAFT (it needs review again). Learners keep the published version meanwhile. */
export async function restoreVersion(id, versionParam) {
  const lesson = await findLesson(id);
  const version = Number.parseInt(versionParam, 10);
  if (!Number.isInteger(version) || version < 1) throw httpError(400, 'INVALID_INPUT', 'version must be a version number');
  const row = await prisma.contentVersion.findUnique({ where: { lessonId_version: { lessonId: id, version } } });
  if (!row) throw httpError(404, 'NOT_FOUND', 'Version not found');
  const snap = row.snapshot || {};
  const asset = snap.mediaUrl ? await prisma.mediaAsset.findFirst({ where: { url: snap.mediaUrl }, select: { publicId: true } }) : null;
  await prisma.$transaction([
    prisma.lesson.update({
      where: { id },
      data: {
        type: snap.type ?? lesson.type,
        minutes: snap.minutes ?? lesson.minutes,
        mediaUrl: snap.mediaUrl ?? null,
        mediaPublicId: asset?.publicId ?? null,
        mediaSize: snap.mediaSize ?? null,
        youtubeUrl: snap.youtubeUrl ?? null,
        youtubeId: snap.youtubeId ?? null,
        status: 'DRAFT',
      },
    }),
    prisma.lessonTranslation.deleteMany({ where: { lessonId: id } }),
    prisma.quizQuestion.deleteMany({ where: { lessonId: id } }),
    prisma.lessonTranslation.createMany({ data: (snap.translations || []).map((t) => ({ ...t, body: t.body ?? undefined, lessonId: id })) }),
    prisma.quizQuestion.createMany({ data: (snap.questions || []).map((q) => ({ ...q, lessonId: id })) }),
  ]);
  return getLesson(id);
}

/** Lessons whose RW or FR text is missing or older than the English text. */
export async function listTranslationQueue() {
  const lessons = await prisma.lesson.findMany({
    orderBy: [{ courseId: 'asc' }, { order: 'asc' }],
    select: {
      id: true,
      type: true,
      status: true,
      translations: { select: { language: true, title: true, updatedAt: true } },
      course: { select: { id: true, slug: true } },
    },
  });
  const queue = [];
  for (const lesson of lessons) {
    const en = lesson.translations.find((t) => t.language === 'EN');
    if (!en) continue; // nothing to translate yet
    const needs = {};
    for (const language of ['RW', 'FR']) {
      const t = lesson.translations.find((x) => x.language === language);
      if (!t) needs[language] = 'MISSING';
      else if (t.updatedAt < en.updatedAt) needs[language] = 'OUTDATED';
    }
    if (Object.keys(needs).length) queue.push({ id: lesson.id, type: lesson.type, status: lesson.status, course: lesson.course, title: en.title, englishUpdatedAt: en.updatedAt, needs });
  }
  return queue;
}
