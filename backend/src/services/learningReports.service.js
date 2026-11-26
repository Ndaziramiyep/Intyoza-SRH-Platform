import ExcelJS from 'exceljs';
import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';
import { AGE_BANDS, GENDERS } from '../lib/audience.js';

// Learning Hub reports (patrick01.md 5.5): reach (learners who started), completions, certificates and where
// learners stop. Learner accounts only (role USER). Filters: category, course, from / to (day the learner
// started), ageGroup, gender, district. Groups of fewer than 5 learners show "<5" and hide their rates.

export const SMALL_GROUP = 5;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A count shown in a report: 1 to 4 become "<5" so no one can be singled out. */
export const masked = (n) => (n > 0 && n < SMALL_GROUP ? `<${SMALL_GROUP}` : n);
const rate = (part, whole) => (whole >= SMALL_GROUP ? Math.round((part / whole) * 1000) / 10 : null);

function readDay(value, field, endOfDay = false) {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !DAY_RE.test(value)) throw httpError(400, 'INVALID_INPUT', `${field} must be a day (YYYY-MM-DD)`);
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  if (Number.isNaN(date.getTime())) throw httpError(400, 'INVALID_INPUT', `${field} is not a real day`);
  return date;
}

function readFilters(query = {}) {
  const filters = {};
  const courseWhere = {};
  if (query.category) {
    filters.category = String(query.category);
    courseWhere.category = isUuid(query.category) ? { is: { id: query.category } } : { is: { slug: String(query.category) } };
  }
  if (query.course) {
    filters.course = String(query.course);
    Object.assign(courseWhere, isUuid(query.course) ? { id: query.course } : { slug: String(query.course) });
  }
  const userWhere = { role: 'USER' };
  if (query.ageGroup) {
    if (!AGE_BANDS.includes(query.ageGroup)) throw httpError(400, 'INVALID_INPUT', `ageGroup must be one of ${AGE_BANDS.join(', ')}`);
    filters.ageGroup = userWhere.ageBand = query.ageGroup;
  }
  if (query.gender) {
    if (!GENDERS.includes(query.gender)) throw httpError(400, 'INVALID_INPUT', `gender must be one of ${GENDERS.join(', ')}`);
    filters.gender = userWhere.gender = query.gender;
  }
  if (query.district) {
    filters.district = String(query.district).slice(0, 100);
    userWhere.district = { equals: filters.district, mode: 'insensitive' };
  }
  const from = readDay(query.from, 'from');
  const to = readDay(query.to, 'to', true);
  if (from && to && from > to) throw httpError(400, 'INVALID_INPUT', 'from must be before to');
  if (from) filters.from = query.from;
  if (to) filters.to = query.to;
  const enrollmentWhere = {
    user: { is: userWhere },
    course: { is: courseWhere },
    ...(from || to ? { startedAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
  };
  return { filters, courseWhere, enrollmentWhere };
}

/** The report as JSON. Counts of 1 to 4 are shown as "<5"; rates are null for groups under 5. */
export async function getReport(query = {}) {
  const { filters, courseWhere, enrollmentWhere } = readFilters(query);

  const enrollments = await prisma.enrollment.findMany({ where: enrollmentWhere, select: { userId: true, courseId: true, completedAt: true } });
  const courseIds = [...new Set(enrollments.map((e) => e.courseId))];
  const courses = await prisma.course.findMany({
    where: { ...courseWhere, OR: [{ status: 'PUBLISHED' }, { id: { in: courseIds } }] },
    orderBy: [{ categoryId: 'asc' }, { order: 'asc' }],
    select: {
      id: true,
      slug: true,
      status: true,
      translations: { where: { language: 'EN' }, select: { title: true } },
      category: { select: { id: true, slug: true } },
      lessons: {
        where: { publishedVersion: { not: null } },
        orderBy: { order: 'asc' },
        select: { id: true, translations: { where: { language: 'EN' }, select: { title: true } } },
      },
    },
  });

  const userIds = [...new Set(enrollments.map((e) => e.userId))];
  const lessonIds = courses.flatMap((c) => c.lessons.map((l) => l.id));
  const [progress, certificates] = await Promise.all([
    userIds.length && lessonIds.length
      ? prisma.lessonProgress.findMany({ where: { userId: { in: userIds }, lessonId: { in: lessonIds }, doneAt: { not: null } }, select: { userId: true, lessonId: true } })
      : [],
    userIds.length
      ? prisma.certificate.findMany({ where: { userId: { in: userIds }, courseId: { in: courses.map((c) => c.id) } }, select: { userId: true, courseId: true } })
      : [],
  ]);
  const done = new Set(progress.map((p) => `${p.userId}:${p.lessonId}`));
  const certified = new Set(certificates.map((c) => `${c.userId}:${c.courseId}`));

  const totals = { reach: 0, completions: 0, certificates: 0 };
  const rows = courses.map((course) => {
    const mine = enrollments.filter((e) => e.courseId === course.id);
    const reach = mine.length;
    const completions = mine.filter((e) => e.completedAt).length;
    const certs = mine.filter((e) => certified.has(`${e.userId}:${course.id}`)).length;
    totals.reach += reach;
    totals.completions += completions;
    totals.certificates += certs;

    // Where learners who did not finish stopped: the number of lessons they finished
    const stops = new Map();
    for (const e of mine.filter((x) => !x.completedAt)) {
      const finished = course.lessons.filter((l) => done.has(`${e.userId}:${l.id}`)).length;
      stops.set(finished, (stops.get(finished) || 0) + 1);
    }
    const dropOff = [...stops.entries()]
      .sort(([a], [b]) => a - b)
      .map(([finished, count]) => ({
        lessonsFinished: finished,
        stoppedBefore: course.lessons[finished] ? { position: finished + 1, lessonId: course.lessons[finished].id, title: course.lessons[finished].translations[0]?.title ?? null } : null,
        learners: masked(count),
      }));

    return {
      courseId: course.id,
      slug: course.slug,
      title: course.translations[0]?.title ?? course.slug,
      category: course.category,
      status: course.status,
      lessons: course.lessons.length,
      reach: masked(reach),
      completions: masked(completions),
      certificates: masked(certs),
      completionRate: rate(completions, reach),
      dropOff: reach >= SMALL_GROUP ? dropOff : [],
    };
  });

  return {
    filters,
    smallGroupRule: `Counts from 1 to ${SMALL_GROUP - 1} are shown as "<${SMALL_GROUP}"; rates are hidden for groups under ${SMALL_GROUP}`,
    totals: {
      reach: masked(totals.reach),
      completions: masked(totals.completions),
      certificates: masked(totals.certificates),
      completionRate: rate(totals.completions, totals.reach),
    },
    courses: rows,
  };
}

/** The same report as an .xlsx file (Buffer). */
export async function exportReport(query = {}) {
  const report = await getReport(query);
  const book = new ExcelJS.Workbook();
  book.creator = 'Intyoza';
  book.created = new Date();

  const summary = book.addWorksheet('Summary');
  summary.columns = [{ width: 28 }, { width: 40 }];
  summary.addRow(['Intyoza Learning Hub report']).font = { bold: true, size: 14 };
  summary.addRow(['Created', new Date().toISOString().slice(0, 10)]);
  summary.addRow([]);
  summary.addRow(['Filters']).font = { bold: true };
  const filterEntries = Object.entries(report.filters);
  if (!filterEntries.length) summary.addRow(['(none)', 'All learners']);
  for (const [key, value] of filterEntries) summary.addRow([key, value]);
  summary.addRow([]);
  summary.addRow(['Totals']).font = { bold: true };
  summary.addRow(['Learners who started', report.totals.reach]);
  summary.addRow(['Completions', report.totals.completions]);
  summary.addRow(['Certificates', report.totals.certificates]);
  summary.addRow(['Completion rate (%)', report.totals.completionRate ?? 'hidden (<5)']);
  summary.addRow([]);
  summary.addRow([report.smallGroupRule]).font = { italic: true };

  const coursesSheet = book.addWorksheet('Courses');
  coursesSheet.columns = [
    { header: 'Course', key: 'title', width: 40 },
    { header: 'Slug', key: 'slug', width: 30 },
    { header: 'Category', key: 'category', width: 22 },
    { header: 'Status', key: 'status', width: 12 },
    { header: 'Published lessons', key: 'lessons', width: 18 },
    { header: 'Started', key: 'reach', width: 10 },
    { header: 'Completed', key: 'completions', width: 12 },
    { header: 'Certificates', key: 'certificates', width: 13 },
    { header: 'Completion rate (%)', key: 'completionRate', width: 20 },
  ];
  coursesSheet.getRow(1).font = { bold: true };
  for (const c of report.courses) {
    coursesSheet.addRow({ ...c, category: c.category?.slug, completionRate: c.completionRate ?? 'hidden' });
  }

  const drop = book.addWorksheet('Where learners stop');
  drop.columns = [
    { header: 'Course', key: 'course', width: 40 },
    { header: 'Lessons finished', key: 'finished', width: 16 },
    { header: 'Stopped before lesson', key: 'position', width: 22 },
    { header: 'Lesson title', key: 'title', width: 40 },
    { header: 'Learners', key: 'learners', width: 10 },
  ];
  drop.getRow(1).font = { bold: true };
  for (const c of report.courses) {
    for (const d of c.dropOff) {
      drop.addRow({ course: c.title, finished: d.lessonsFinished, position: d.stoppedBefore?.position ?? '-', title: d.stoppedBefore?.title ?? '', learners: d.learners });
    }
  }

  return Buffer.from(await book.xlsx.writeBuffer());
}
