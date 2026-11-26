import crypto from 'node:crypto';
import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';
import { audienceWhere, canSeeAudience } from '../lib/audience.js';
import { videoObject, withVideo } from '../lib/youtube.js';

// Learning Hub, learner side (patrick01.md section 7). Only PUBLISHED courses the user may see (gender and age of the
// course and of its category), and only published lesson snapshots, never drafts.

const courseNotFound = () => httpError(404, 'NOT_FOUND', 'Course not found');
const lessonNotFound = () => httpError(404, 'NOT_FOUND', 'Lesson not found');
const hiddenTopics = (access) => access?.hiddenCategoryIds || [];

/** Prisma filter: published courses this user may see. */
function visibleCoursesWhere(access) {
  if (!access || access.unrestricted) return { status: 'PUBLISHED' };
  const hidden = hiddenTopics(access);
  return {
    status: 'PUBLISHED',
    AND: [audienceWhere(access), { category: { is: { visible: true, ...audienceWhere(access), ...(hidden.length ? { id: { notIn: hidden } } : {}) } } }],
  };
}

function canSeeCourse(access, course) {
  if (!course || course.status !== 'PUBLISHED') return false;
  if (access?.unrestricted) return true;
  return (
    course.category?.visible !== false &&
    !hiddenTopics(access).includes(course.categoryId) &&
    canSeeAudience(access, course.category) &&
    canSeeAudience(access, course)
  );
}

const COURSE_SELECT = {
  id: true,
  slug: true,
  categoryId: true,
  coverUrl: true,
  youtubeId: true,
  ageGroups: true,
  genders: true,
  givesCertificate: true,
  status: true,
  publishedAt: true,
  translations: { select: { language: true, title: true, description: true, whatYouLearn: true } },
  category: { select: { id: true, slug: true, nameEn: true, nameRw: true, visible: true, ageGroups: true, genders: true } },
  lessons: { where: { publishedVersion: { not: null } }, orderBy: { order: 'asc' }, select: { id: true, minutes: true, order: true, publishedVersion: true } },
};

function presentCourse({ ageGroups: _a, genders: _g, status: _s, category, lessons, ...course }, progress) {
  const cat = category ? { id: category.id, slug: category.slug, nameEn: category.nameEn, nameRw: category.nameRw } : null;
  return withVideo({
    ...course,
    category: cat,
    lessonsCount: lessons.length,
    minutes: lessons.reduce((sum, l) => sum + l.minutes, 0),
    ...(progress !== undefined ? { progress } : {}),
  });
}

async function progressFor(userId, courses) {
  if (!userId || !courses.length) return new Map();
  const ids = courses.map((c) => c.id);
  const lessonIds = courses.flatMap((c) => c.lessons.map((l) => l.id));
  const [enrollments, done] = await Promise.all([
    prisma.enrollment.findMany({ where: { userId, courseId: { in: ids } }, select: { courseId: true, startedAt: true, completedAt: true, lastLessonId: true } }),
    lessonIds.length ? prisma.lessonProgress.findMany({ where: { userId, lessonId: { in: lessonIds }, doneAt: { not: null } }, select: { lessonId: true } }) : [],
  ]);
  const doneIds = new Set(done.map((d) => d.lessonId));
  return new Map(
    enrollments.map((e) => {
      const course = courses.find((c) => c.id === e.courseId);
      return [e.courseId, { ...e, courseId: undefined, lessonsDone: course.lessons.filter((l) => doneIds.has(l.id)).length }];
    }),
  );
}

/** Published courses the user may see, with the user's progress when logged in. */
export async function listCourses({ access, userId } = {}) {
  const courses = await prisma.course.findMany({ where: visibleCoursesWhere(access), select: COURSE_SELECT, orderBy: [{ order: 'asc' }, { publishedAt: 'desc' }] });
  const progress = await progressFor(userId, courses);
  return courses.map((c) => presentCourse(c, userId ? progress.get(c.id) || null : undefined));
}

async function findVisibleCourse(slug, access) {
  const course = await prisma.course.findUnique({ where: { slug: String(slug) }, select: COURSE_SELECT });
  if (!canSeeCourse(access, course)) throw courseNotFound(); // hidden and unpublished courses look the same: 404
  return course;
}

async function snapshots(lessons) {
  if (!lessons.length) return new Map();
  const rows = await prisma.contentVersion.findMany({
    where: { OR: lessons.map((l) => ({ lessonId: l.id, version: l.publishedVersion })) },
    select: { lessonId: true, version: true, snapshot: true },
  });
  return new Map(rows.map((r) => [r.lessonId, r]));
}

/** One course with its published lessons (titles from the published snapshots). */
export async function getCourse(slug, { access, userId } = {}) {
  const course = await findVisibleCourse(slug, access);
  const [snaps, progress, doneRows] = await Promise.all([
    snapshots(course.lessons),
    progressFor(userId, [course]),
    userId && course.lessons.length
      ? prisma.lessonProgress.findMany({ where: { userId, lessonId: { in: course.lessons.map((l) => l.id) }, doneAt: { not: null } }, select: { lessonId: true } })
      : [],
  ]);
  const done = new Set(doneRows.map((d) => d.lessonId));
  const lessons = course.lessons.map((l, index) => {
    const snap = snaps.get(l.id)?.snapshot || {};
    const video = videoObject(snap.youtubeId);
    return {
      id: l.id,
      position: index + 1,
      type: snap.type,
      minutes: snap.minutes ?? l.minutes,
      mediaSize: snap.mediaSize ?? null,
      titles: (snap.translations || []).map((t) => ({ language: t.language, title: t.title })),
      ...(video ? { video } : {}),
      ...(userId ? { done: done.has(l.id) } : {}),
    };
  });
  return { ...presentCourse(course, userId ? progress.get(course.id) || null : undefined), lessons };
}

/** Enrol (safe to repeat). */
export async function startCourse(slug, { access, userId }) {
  const course = await findVisibleCourse(slug, access);
  return prisma.enrollment.upsert({
    where: { userId_courseId: { userId, courseId: course.id } },
    create: { userId, courseId: course.id, lastLessonId: course.lessons[0]?.id ?? null },
    update: {},
    select: { courseId: true, startedAt: true, completedAt: true, lastLessonId: true },
  });
}

async function findVisibleLesson(id, access) {
  if (!isUuid(id)) throw lessonNotFound();
  const lesson = await prisma.lesson.findUnique({
    where: { id },
    select: { id: true, courseId: true, publishedVersion: true, course: { select: COURSE_SELECT } },
  });
  if (!lesson || lesson.publishedVersion === null || !canSeeCourse(access, lesson.course)) throw lessonNotFound();
  return lesson;
}

/** A lesson as learners see it: always its published snapshot, never the draft. */
export async function getLesson(id, { access, userId } = {}) {
  const lesson = await findVisibleLesson(id, access);
  const version = await prisma.contentVersion.findUnique({ where: { lessonId_version: { lessonId: id, version: lesson.publishedVersion } } });
  if (!version) throw lessonNotFound();
  const snap = version.snapshot || {};
  const lessons = lesson.course.lessons;
  const index = lessons.findIndex((l) => l.id === id);
  const done = userId ? await prisma.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId: id } }, select: { doneAt: true } }) : null;
  const video = videoObject(snap.youtubeId);
  return {
    id,
    course: { id: lesson.course.id, slug: lesson.course.slug },
    position: index + 1,
    lessonsCount: lessons.length,
    previousLessonId: lessons[index - 1]?.id ?? null,
    nextLessonId: lessons[index + 1]?.id ?? null,
    version: version.version,
    type: snap.type,
    minutes: snap.minutes,
    mediaUrl: snap.mediaUrl ?? null,
    mediaSize: snap.mediaSize ?? null,
    ...(video ? { video } : {}),
    translations: snap.translations || [],
    questions: snap.questions || [],
    ...(userId ? { done: Boolean(done?.doneAt) } : {}),
  };
}

function certificateCode() {
  return `INT-${crypto.randomBytes(4).toString('hex').toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

async function issueCertificate(userId, courseId) {
  const existing = await prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } });
  if (existing) return existing;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await prisma.certificate.create({ data: { userId, courseId, code: certificateCode() } });
    } catch (err) {
      if (err?.code !== 'P2002') throw err;
      const again = await prisma.certificate.findUnique({ where: { userId_courseId: { userId, courseId } } });
      if (again) return again; // made by a request at the same time
    }
  }
  throw httpError(500, 'CERTIFICATE_FAILED', 'Could not create the certificate');
}

/**
 * Marks a lesson finished (enrols the user if needed). When every published lesson of the course is done,
 * the course is completed and, if it gives one, a certificate is issued.
 */
export async function markLessonDone(id, { access, userId }) {
  const lesson = await findVisibleLesson(id, access);
  const course = lesson.course;
  const now = new Date();
  await prisma.enrollment.upsert({
    where: { userId_courseId: { userId, courseId: course.id } },
    create: { userId, courseId: course.id, lastLessonId: id },
    update: { lastLessonId: id },
  });
  const existing = await prisma.lessonProgress.findUnique({ where: { userId_lessonId: { userId, lessonId: id } } });
  const progress = existing?.doneAt
    ? existing
    : await prisma.lessonProgress.upsert({
        where: { userId_lessonId: { userId, lessonId: id } },
        create: { userId, lessonId: id, doneAt: now },
        update: { doneAt: now },
      });

  const lessonIds = course.lessons.map((l) => l.id);
  const doneCount = await prisma.lessonProgress.count({ where: { userId, lessonId: { in: lessonIds }, doneAt: { not: null } } });
  let enrollment = await prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId: course.id } } });
  let certificate = null;
  if (doneCount === lessonIds.length) {
    if (!enrollment.completedAt) {
      enrollment = await prisma.enrollment.update({ where: { id: enrollment.id }, data: { completedAt: now } });
    }
    if (course.givesCertificate) certificate = await issueCertificate(userId, course.id);
  }
  return {
    progress: { lessonId: id, doneAt: progress.doneAt },
    course: { id: course.id, slug: course.slug, lessonsDone: doneCount, lessonsCount: lessonIds.length, completedAt: enrollment.completedAt },
    certificate: certificate ? { code: certificate.code, issuedAt: certificate.issuedAt } : null,
  };
}

/** The user's certificates, newest first. */
export async function listCertificates(userId) {
  return prisma.certificate.findMany({
    where: { userId },
    orderBy: { issuedAt: 'desc' },
    select: {
      code: true,
      issuedAt: true,
      course: { select: { id: true, slug: true, translations: { select: { language: true, title: true } } } },
    },
  });
}
