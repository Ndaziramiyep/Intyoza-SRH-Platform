import { Prisma } from '@prisma/client';
import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';
import { validateAudience } from '../lib/audience.js';
import { youtubeFields, withVideo } from '../lib/youtube.js';
import { uploadMedia } from '../lib/cloudinary.js';

// Learning Hub courses and lessons, admin side (patrick01.md section 5).
// The review and publishing workflow is in lessonReview.service.js.

export const LANGUAGES = ['EN', 'RW', 'FR'];
const LESSON_TYPES = ['ARTICLE', 'AUDIO', 'VIDEO', 'MYTH_FACT', 'QUIZ'];
const ALL_STATUSES = ['DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED'];
const COURSE_STATUSES = ['DRAFT', 'PUBLISHED'];
// A change to a lesson in one of these states sends it back to DRAFT (learners keep the published version)
const LOCKED_STATUSES = ['IN_REVIEW', 'APPROVED', 'PUBLISHED'];
const QUIZ_USES = ['BEFORE', 'AFTER', 'BOTH'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TITLE_MAX = 200;
const TEXT_MAX = 20_000;
const POINT_MAX = 200;
const SCREENS_MAX = 30;
const QUESTIONS_MAX = 30;
const URL_MAX = 1000;

const courseNotFound = () => httpError(404, 'NOT_FOUND', 'Course not found');
const lessonNotFound = () => httpError(404, 'NOT_FOUND', 'Lesson not found');
const isHttps = (url) => typeof url === 'string' && /^https:\/\/\S+$/.test(url) && url.length <= URL_MAX;

export function checkLanguage(language) {
  if (!LANGUAGES.includes(language)) throw httpError(400, 'INVALID_INPUT', `language must be one of ${LANGUAGES.join(', ')}`);
}

function checkText(value, field, max, { required = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError(400, 'INVALID_INPUT', `${field} is required`);
    return null;
  }
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw httpError(400, 'INVALID_INPUT', `${field} must be text of at most ${max} characters`);
  }
  return value.trim();
}

function checkInt(value, field, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw httpError(400, 'INVALID_INPUT', `${field} must be a whole number from ${min} to ${max}`);
  }
  return value;
}

/** "Family planning: the basics" → "family-planning-the-basics" */
export function slugify(text) {
  return String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** A free slug for `model` ("course" or "category"), adding -2, -3… when needed. */
export async function freeSlug(model, base, exceptId) {
  const root = base || 'item';
  for (let n = 1; n < 1000; n += 1) {
    const slug = n === 1 ? root : `${root}-${n}`;
    const taken = await prisma[model].findFirst({ where: { slug, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
    if (!taken) return slug;
  }
  throw httpError(409, 'SLUG_IN_USE', 'Could not find a free slug');
}

// --- Courses ---

const COURSE_LIST_INCLUDE = {
  translations: { select: { language: true, title: true } },
  category: { select: { id: true, slug: true, nameEn: true } },
  lessons: { select: { minutes: true, status: true, publishedVersion: true } },
  _count: { select: { lessons: true, enrollments: true, certificates: true } },
};

/** Checks { title, description?, whatYouLearn? } for one language. */
function courseTranslationFields(body = {}, language) {
  const whatYouLearn = body.whatYouLearn ?? [];
  if (
    !Array.isArray(whatYouLearn) ||
    whatYouLearn.length > 5 ||
    !whatYouLearn.every((p) => typeof p === 'string' && p.trim() && p.length <= POINT_MAX)
  ) {
    throw httpError(400, 'INVALID_INPUT', `${language}.whatYouLearn must be a list of at most 5 points of at most ${POINT_MAX} characters`);
  }
  return {
    title: checkText(body.title, `${language}.title`, TITLE_MAX, { required: true }),
    description: checkText(body.description, `${language}.description`, TEXT_MAX),
    whatYouLearn: whatYouLearn.map((p) => p.trim()),
  };
}

/** translations: { EN: { title, description, whatYouLearn }, RW: {…}, FR: {…} } → [{ language, ...fields }] */
function readCourseTranslations(value) {
  if (value === undefined) return [];
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw httpError(400, 'INVALID_INPUT', 'translations must be an object: { EN: { title, description, whatYouLearn }, RW: {…}, FR: {…} }');
  }
  return Object.entries(value).map(([language, fields]) => {
    checkLanguage(language);
    return { language, ...courseTranslationFields(fields || {}, language) };
  });
}

/** Checks the course fields sent. On create, categoryId is required; the slug is made from the English title when not sent. */
async function courseData(body = {}, { courseId = null } = {}) {
  const data = { ...validateAudience(body) };
  const translations = readCourseTranslations(body.translations);

  if (body.categoryId !== undefined || !courseId) {
    if (!isUuid(body.categoryId)) throw httpError(400, 'INVALID_INPUT', 'categoryId must be the id of a category');
    const category = await prisma.category.findUnique({ where: { id: body.categoryId }, select: { id: true } });
    if (!category) throw httpError(400, 'INVALID_INPUT', 'categoryId does not match any category');
    data.categoryId = body.categoryId;
  }
  if (body.slug !== undefined && body.slug !== null && body.slug !== '') {
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    if (!SLUG_RE.test(slug)) throw httpError(400, 'INVALID_INPUT', 'slug may only contain lowercase letters, numbers and dashes');
    const taken = await prisma.course.findFirst({ where: { slug, ...(courseId ? { NOT: { id: courseId } } : {}) }, select: { id: true } });
    if (taken) throw httpError(409, 'SLUG_IN_USE', `A course with slug "${slug}" already exists`);
    data.slug = slug;
  } else if (!courseId) {
    const en = translations.find((t) => t.language === 'EN');
    if (!en) throw httpError(400, 'INVALID_INPUT', 'Send a slug, or translations.EN.title to make one from');
    data.slug = await freeSlug('course', slugify(en.title));
  }
  if (body.order !== undefined) data.order = checkInt(body.order, 'order', 0, 10_000);
  if (body.givesCertificate !== undefined) {
    if (typeof body.givesCertificate !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'givesCertificate must be true or false');
    data.givesCertificate = body.givesCertificate;
  }
  if (body.coverUrl !== undefined) {
    if (body.coverUrl !== null && body.coverUrl !== '' && !isHttps(body.coverUrl)) throw httpError(400, 'INVALID_INPUT', 'coverUrl must be an https link');
    data.coverUrl = body.coverUrl || null;
    data.coverPublicId = null;
  }
  const youtube = await youtubeFields(body);
  if (youtube) Object.assign(data, youtube);
  return { data, translations };
}

const translationWrites = (courseId, translations) =>
  translations.map(({ language, ...fields }) =>
    prisma.courseTranslation.upsert({
      where: { courseId_language: { courseId, language } },
      create: { courseId, language, ...fields },
      update: fields,
    }),
  );

const presentListCourse = ({ lessons, ...course }) =>
  withVideo({
    ...course,
    languages: course.translations.map((t) => t.language),
    minutes: lessons.reduce((sum, l) => sum + l.minutes, 0),
    publishedLessons: lessons.filter((l) => l.publishedVersion !== null).length,
  });

/** ?category= (id or slug) or ?categoryId=, ?status=. Every stage, with lesson count, minutes and languages filled in. */
export async function listCourses({ category, categoryId, status } = {}) {
  const where = {};
  const cat = category ?? categoryId;
  if (cat !== undefined && cat !== '') {
    if (isUuid(cat)) where.categoryId = cat;
    else where.category = { is: { slug: String(cat) } };
  }
  if (status !== undefined) {
    if (!ALL_STATUSES.includes(status)) throw httpError(400, 'INVALID_INPUT', `status must be one of ${ALL_STATUSES.join(', ')}`);
    where.status = status;
  }
  const courses = await prisma.course.findMany({ where, include: COURSE_LIST_INCLUDE, orderBy: [{ categoryId: 'asc' }, { order: 'asc' }] });
  return courses.map(presentListCourse);
}

/** One course with all its translations and its lessons (in order). */
export async function getCourse(id) {
  if (!isUuid(id)) throw courseNotFound();
  const course = await prisma.course.findUnique({
    where: { id },
    omit: { coverPublicId: true },
    include: {
      translations: true,
      category: { select: { id: true, slug: true, nameEn: true, ageGroups: true, genders: true } },
      lessons: {
        orderBy: { order: 'asc' },
        omit: { mediaPublicId: true },
        include: { translations: { select: { language: true, title: true, updatedAt: true } }, _count: { select: { quizQuestions: true } } },
      },
      _count: { select: { enrollments: true, certificates: true } },
    },
  });
  if (!course) throw courseNotFound();
  return withVideo({ ...course, lessons: course.lessons.map(withVideo) });
}

/**
 * Body: { categoryId, slug?, translations?: { EN: { title, description, whatYouLearn }, RW…, FR… }, coverUrl?, youtubeUrl?,
 * ageGroups?, genders?, givesCertificate?, order? }. Starts as DRAFT.
 */
export async function createCourse(body = {}) {
  const { data, translations } = await courseData(body);
  const course = await prisma.course.create({ data: { ageGroups: [], genders: [], ...data, status: 'DRAFT' } });
  if (translations.length) await prisma.$transaction(translationWrites(course.id, translations));
  return getCourse(course.id);
}

/** PUT and PATCH: only the fields sent are changed. */
export async function updateCourse(id, body = {}) {
  await getCourse(id);
  if (body.status !== undefined) throw httpError(400, 'INVALID_INPUT', 'Use PATCH /admin/courses/:id/status to publish or unpublish');
  const { data, translations } = await courseData(body, { courseId: id });
  if (!Object.keys(data).length && !translations.length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  await prisma.$transaction([...(Object.keys(data).length ? [prisma.course.update({ where: { id }, data })] : []), ...translationWrites(id, translations)]);
  return getCourse(id);
}

/** Body: { title, description?, whatYouLearn? (up to 5 points; 3 to 5 needed to publish) } */
export async function putCourseTranslation(id, language, body = {}) {
  checkLanguage(language);
  await getCourse(id);
  await prisma.$transaction(translationWrites(id, [{ language, ...courseTranslationFields(body, language) }]));
  return getCourse(id);
}

export async function deleteCourseTranslation(id, language) {
  checkLanguage(language);
  const course = await getCourse(id);
  if (['EN', 'RW'].includes(language) && course.status === 'PUBLISHED') {
    throw httpError(409, 'IN_USE', 'A published course needs its English and Kinyarwanda text. Unpublish it first');
  }
  await prisma.courseTranslation.deleteMany({ where: { courseId: id, language } });
  return getCourse(id);
}

/** What is missing before a course can be published: EN and RW titles with 3 to 5 points, and a published lesson. */
export function courseProblems(course) {
  const problems = [];
  for (const language of ['EN', 'RW']) {
    const t = course.translations.find((x) => x.language === language);
    if (!t) problems.push(`Add the ${language} title (translations.${language})`);
    else if (t.whatYouLearn.length < 3) problems.push(`Add 3 to 5 "whatYouLearn" points in ${language}`);
  }
  if (!course.lessons.some((l) => l.publishedVersion !== null)) problems.push('Publish at least one lesson (POST /admin/lessons/:id/publish)');
  return problems;
}

/** DRAFT or PUBLISHED by hand. Publishing needs the same checks as the automatic rule (courseProblems). */
export async function setCourseStatus(id, status) {
  if (!COURSE_STATUSES.includes(status)) throw httpError(400, 'INVALID_INPUT', `status must be one of ${COURSE_STATUSES.join(', ')}`);
  const course = await getCourse(id);
  if (status === 'PUBLISHED') {
    const problems = courseProblems(course);
    if (problems.length) throw httpError(422, 'NOT_READY', 'The course is not ready to publish', problems);
  }
  await prisma.course.update({
    where: { id },
    data: { status, publishedAt: status === 'PUBLISHED' ? course.publishedAt ?? new Date() : course.publishedAt },
  });
  return getCourse(id);
}

/** Called after a lesson is published: a DRAFT course that is now ready becomes PUBLISHED. Returns true if it did. */
export async function publishCourseIfReady(courseId) {
  const course = await getCourse(courseId);
  if (course.status === 'PUBLISHED' || courseProblems(course).length) return false;
  await prisma.course.update({ where: { id: courseId }, data: { status: 'PUBLISHED', publishedAt: course.publishedAt ?? new Date() } });
  return true;
}

/** Refused with 409 HAS_LEARNERS when someone started it, unless `confirm` is true (their progress is deleted too). */
export async function deleteCourse(id, { confirm = false } = {}) {
  const course = await getCourse(id);
  if (course._count.enrollments > 0 && !confirm) {
    throw httpError(
      409,
      'HAS_LEARNERS',
      `${course._count.enrollments} learner(s) started this course. Send ?confirm=true to delete it with their progress`,
    );
  }
  await prisma.course.delete({ where: { id } });
}

/** Body: { ids } = every lesson of the course, in the new order. */
export async function reorderLessons(courseId, ids) {
  const course = await getCourse(courseId);
  const current = course.lessons.map((l) => l.id);
  if (!Array.isArray(ids) || ids.length !== current.length || new Set(ids).size !== ids.length || !ids.every((id) => current.includes(id))) {
    throw httpError(400, 'INVALID_INPUT', 'ids must list every lesson of this course once, in the new order');
  }
  await prisma.$transaction(ids.map((id, order) => prisma.lesson.update({ where: { id }, data: { order } })));
  return getCourse(courseId);
}

// --- Lessons ---

const LESSON_INCLUDE = {
  translations: { orderBy: { language: 'asc' } },
  quizQuestions: { orderBy: [{ language: 'asc' }, { order: 'asc' }] },
  reviews: { orderBy: { createdAt: 'desc' }, take: 1, include: { reviewer: { select: { id: true, alias: true, email: true } } } },
  course: { select: { id: true, slug: true, status: true } },
  _count: { select: { progress: true, versions: true } },
};

export async function findLesson(id) {
  if (!isUuid(id)) throw lessonNotFound();
  const lesson = await prisma.lesson.findUnique({ where: { id }, include: LESSON_INCLUDE });
  if (!lesson) throw lessonNotFound();
  return lesson;
}

/** One lesson with its translations, quiz questions and last review (and `video` when it has a YouTube link). */
export async function getLesson(id) {
  const { reviews, ...lesson } = await findLesson(id);
  delete lesson.mediaPublicId; // internal Cloudinary id
  return withVideo({ ...lesson, lastReview: reviews[0] || null });
}

/** Body: { type, order?, minutes? }. Without order it goes after the last lesson. */
export async function createLesson(courseId, body = {}) {
  await getCourse(courseId);
  if (!LESSON_TYPES.includes(body.type)) throw httpError(400, 'INVALID_INPUT', `type must be one of ${LESSON_TYPES.join(', ')}`);
  const data = { type: body.type };
  if (body.minutes !== undefined) data.minutes = checkInt(body.minutes, 'minutes', 1, 180);
  if (body.order !== undefined) data.order = checkInt(body.order, 'order', 0, 1000);
  else {
    const last = await prisma.lesson.findFirst({ where: { courseId }, orderBy: { order: 'desc' }, select: { order: true } });
    data.order = last ? last.order + 1 : 0;
  }
  const lesson = await prisma.lesson.create({ data: { ...data, courseId } });
  return getLesson(lesson.id);
}

/** Checks quiz questions for one language: [{ question, options (2–4; 2 for MYTH_FACT), correctIndex, explanation?, use? }] */
function readQuestions(value, language, type) {
  if (!Array.isArray(value) || value.length > QUESTIONS_MAX) {
    throw httpError(400, 'INVALID_INPUT', `questions must be a list of at most ${QUESTIONS_MAX} questions`);
  }
  return value.map((q, order) => {
    const where = `questions[${order}]`;
    if (!q || typeof q !== 'object') throw httpError(400, 'INVALID_INPUT', `${where} must be an object`);
    const options = q.options;
    const [min, max] = type === 'MYTH_FACT' ? [2, 2] : [2, 4];
    if (!Array.isArray(options) || options.length < min || options.length > max || !options.every((o) => typeof o === 'string' && o.trim() && o.length <= 300)) {
      throw httpError(400, 'INVALID_INPUT', `${where}.options must be ${min === max ? min : `${min} to ${max}`} answers of at most 300 characters`);
    }
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= options.length) {
      throw httpError(400, 'INVALID_INPUT', `${where}.correctIndex must point to one of the options`);
    }
    if (q.use !== undefined && !QUIZ_USES.includes(q.use)) throw httpError(400, 'INVALID_INPUT', `${where}.use must be one of ${QUIZ_USES.join(', ')}`);
    return {
      order,
      language,
      question: checkText(q.question, `${where}.question`, 2000, { required: true }),
      options: options.map((o) => o.trim()),
      correctIndex: q.correctIndex,
      explanation: checkText(q.explanation, `${where}.explanation`, 4000),
      use: q.use || 'BOTH',
    };
  });
}

/** Checks { title, body?, transcript?, subtitlesUrl? } for one language. */
function lessonTextFields(body = {}, { titleRequired = true } = {}) {
  let screens;
  if (body.body !== undefined) {
    if (body.body === null) screens = null;
    else if (
      !Array.isArray(body.body) ||
      body.body.length > SCREENS_MAX ||
      !body.body.every(
        (s) => s && typeof s.text === 'string' && s.text.trim() && s.text.length <= TEXT_MAX && (s.imageUrl === undefined || s.imageUrl === null || isHttps(s.imageUrl)),
      )
    ) {
      throw httpError(400, 'INVALID_INPUT', `body must be a list of at most ${SCREENS_MAX} screens: { text, imageUrl? (https) }`);
    } else screens = body.body.map((s) => ({ text: s.text.trim(), ...(s.imageUrl ? { imageUrl: s.imageUrl } : {}) }));
  }
  if (body.subtitlesUrl !== undefined && body.subtitlesUrl !== null && body.subtitlesUrl !== '' && !isHttps(body.subtitlesUrl)) {
    throw httpError(400, 'INVALID_INPUT', 'subtitlesUrl must be an https link');
  }
  const fields = {};
  if (body.title !== undefined || titleRequired) fields.title = checkText(body.title, 'title', TITLE_MAX, { required: true });
  if (screens !== undefined) fields.body = screens === null ? Prisma.DbNull : screens;
  if (body.transcript !== undefined) fields.transcript = checkText(body.transcript, 'transcript', TEXT_MAX * 5);
  if (body.subtitlesUrl !== undefined) fields.subtitlesUrl = body.subtitlesUrl || null;
  return fields;
}

const MEDIA_FOR_TYPE = { AUDIO: ['AUDIO'], VIDEO: ['VIDEO'], ARTICLE: ['IMAGE'], MYTH_FACT: ['IMAGE'], QUIZ: ['IMAGE'] };

/** A change to a lesson that is in review, approved or published sends it back to DRAFT. */
const backToDraft = (lesson) => (LOCKED_STATUSES.includes(lesson.status) ? { status: 'DRAFT' } : {});

/**
 * PUT (and PATCH) /admin/lessons/:id. Body (all optional): { type, order, minutes, mediaId (from POST /admin/media) | null,
 * youtubeUrl | null, title, body, transcript, subtitlesUrl (English text), questions (English quiz questions) }.
 * A VIDEO lesson has either an uploaded file or a YouTube link, not both.
 */
export async function updateLesson(id, body = {}) {
  const lesson = await findLesson(id);
  if (body.status !== undefined) {
    throw httpError(400, 'INVALID_INPUT', 'status changes through submit, review and publish (POST /admin/lessons/:id/submit)');
  }
  const data = {};
  if (body.type !== undefined) {
    if (!LESSON_TYPES.includes(body.type)) throw httpError(400, 'INVALID_INPUT', `type must be one of ${LESSON_TYPES.join(', ')}`);
    data.type = body.type;
  }
  if (body.minutes !== undefined) data.minutes = checkInt(body.minutes, 'minutes', 1, 180);
  const type = data.type || lesson.type;

  const hasMedia = body.mediaId !== undefined && body.mediaId !== null && body.mediaId !== '';
  const youtube = await youtubeFields(body);
  if (hasMedia && youtube?.youtubeId) throw httpError(400, 'MEDIA_CONFLICT', 'A video lesson has either an uploaded file or a YouTube link, not both');
  if (youtube?.youtubeId) {
    if (type !== 'VIDEO') throw httpError(400, 'INVALID_INPUT', 'Only VIDEO lessons can have a YouTube link');
    Object.assign(data, youtube, { mediaUrl: null, mediaPublicId: null, mediaSize: null });
  } else if (youtube) Object.assign(data, youtube);
  if (body.mediaId !== undefined) {
    if (!hasMedia) Object.assign(data, { mediaUrl: null, mediaPublicId: null, mediaSize: null });
    else {
      const asset = isUuid(body.mediaId) ? await prisma.mediaAsset.findUnique({ where: { id: body.mediaId } }) : null;
      if (!asset) throw httpError(400, 'INVALID_INPUT', 'mediaId does not match any uploaded file (POST /admin/media)');
      if (!MEDIA_FOR_TYPE[type].includes(asset.kind)) {
        throw httpError(400, 'INVALID_INPUT', `A ${type} lesson takes a file of kind ${MEDIA_FOR_TYPE[type].join(' or ')}, not ${asset.kind}`);
      }
      Object.assign(data, { mediaUrl: asset.url, mediaPublicId: asset.publicId, mediaSize: asset.sizeBytes });
      if (type === 'VIDEO') Object.assign(data, { youtubeUrl: null, youtubeId: null });
    }
  }
  if (data.type && data.type !== 'VIDEO' && (lesson.youtubeId || data.youtubeId)) Object.assign(data, { youtubeUrl: null, youtubeId: null });

  const text = lessonTextFields(body, { titleRequired: false });
  const questions = body.questions !== undefined ? readQuestions(body.questions, 'EN', type) : null;
  const changesContent = Object.keys(data).length > 0 || Object.keys(text).length > 0 || questions !== null;
  if (body.order !== undefined) data.order = checkInt(body.order, 'order', 0, 1000);
  if (!changesContent && data.order === undefined) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');

  const en = lesson.translations.find((t) => t.language === 'EN');
  if (Object.keys(text).length && !en && !text.title) throw httpError(400, 'INVALID_INPUT', 'title is required for the first English text');

  await prisma.$transaction([
    prisma.lesson.update({ where: { id }, data: { ...data, ...(changesContent ? backToDraft(lesson) : {}) } }),
    ...(Object.keys(text).length
      ? [prisma.lessonTranslation.upsert({ where: { lessonId_language: { lessonId: id, language: 'EN' } }, create: { lessonId: id, language: 'EN', ...text }, update: text })]
      : []),
    ...(questions !== null
      ? [prisma.quizQuestion.deleteMany({ where: { lessonId: id, language: 'EN' } }), prisma.quizQuestion.createMany({ data: questions.map((q) => ({ ...q, lessonId: id })) })]
      : []),
  ]);
  return getLesson(id);
}

/** Refused with 409 HAS_LEARNERS when learners have progress on it, unless `confirm` is true. */
export async function deleteLesson(id, { confirm = false } = {}) {
  const lesson = await findLesson(id);
  if (lesson._count.progress > 0 && !confirm) {
    throw httpError(409, 'HAS_LEARNERS', `${lesson._count.progress} learner(s) have progress on this lesson. Send ?confirm=true to delete it`);
  }
  await prisma.lesson.delete({ where: { id } });
}

/**
 * Body: { title, body? (screens: [{ text, imageUrl? }]), transcript?, subtitlesUrl?, questions? } for one language.
 * A translator may write RW and FR, never EN. The lesson goes back to DRAFT if it was in review, approved or published.
 */
export async function putLessonTranslation(id, language, body = {}, user = null) {
  checkLanguage(language);
  if (user?.role === 'TRANSLATOR' && language === 'EN') throw httpError(403, 'FORBIDDEN', 'Translators can write Kinyarwanda and French, not English');
  const lesson = await findLesson(id);
  const fields = lessonTextFields(body);
  const questions = body.questions !== undefined ? readQuestions(body.questions, language, lesson.type) : null;
  await prisma.$transaction([
    prisma.lessonTranslation.upsert({
      where: { lessonId_language: { lessonId: id, language } },
      create: { lessonId: id, language, ...fields },
      update: fields,
    }),
    ...(questions !== null
      ? [prisma.quizQuestion.deleteMany({ where: { lessonId: id, language } }), prisma.quizQuestion.createMany({ data: questions.map((q) => ({ ...q, lessonId: id })) })]
      : []),
    ...(LOCKED_STATUSES.includes(lesson.status) ? [prisma.lesson.update({ where: { id }, data: backToDraft(lesson) })] : []),
  ]);
  return getLesson(id);
}

export async function deleteLessonTranslation(id, language) {
  checkLanguage(language);
  const lesson = await findLesson(id);
  await prisma.$transaction([
    prisma.lessonTranslation.deleteMany({ where: { lessonId: id, language } }),
    prisma.quizQuestion.deleteMany({ where: { lessonId: id, language } }),
    ...(LOCKED_STATUSES.includes(lesson.status) ? [prisma.lesson.update({ where: { id }, data: backToDraft(lesson) })] : []),
  ]);
  return getLesson(id);
}

// --- Media (POST /admin/media) ---

const MEDIA_FOLDER = 'intyoza/lessons';
const CLOUDINARY_TYPE = { IMAGE: 'image', AUDIO: 'video', VIDEO: 'video' }; // Cloudinary stores audio as "video"

/** Uploads one image, audio or video file and records it, so a lesson can use it (mediaId). */
export async function createMediaAsset(file, userId, { upload = uploadMedia } = {}) {
  if (!file) throw httpError(400, 'INVALID_FILE', 'Send the file in the "file" field');
  const kind = file.kind; // IMAGE | AUDIO | VIDEO
  const stored = await upload(file.path, CLOUDINARY_TYPE[kind], { folder: MEDIA_FOLDER });
  return prisma.mediaAsset.create({
    data: { url: stored.url, publicId: stored.publicId, kind, sizeBytes: file.size ?? stored.bytes ?? 0, uploadedById: userId || null },
    select: { id: true, url: true, kind: true, sizeBytes: true, createdAt: true },
  });
}
