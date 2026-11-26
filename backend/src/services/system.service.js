import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';

const toCounts = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r._count._all]));

/** Totals for the admin dashboard. */
export async function getStats() {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [
    users,
    newThisWeek,
    suspended,
    byRole,
    byAgeBand,
    byGender,
    categories,
    articles,
    courses,
    publishedCourses,
    myths,
    spaces,
    posts,
    facilities,
    pendingReports,
    pendingSubmissions,
    pendingReferrals,
  ] = await prisma.$transaction([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
    prisma.user.count({ where: { disabledAt: { not: null } } }),
    prisma.user.groupBy({ by: ['role'], orderBy: { role: 'asc' }, _count: { _all: true } }),
    prisma.user.groupBy({ by: ['ageBand'], orderBy: { ageBand: 'asc' }, _count: { _all: true } }),
    prisma.user.groupBy({ by: ['gender'], orderBy: { gender: 'asc' }, _count: { _all: true } }),
    prisma.category.count(),
    prisma.article.count(),
    prisma.course.count(),
    prisma.course.count({ where: { status: 'PUBLISHED' } }),
    prisma.myth.count(),
    prisma.communitySpace.count(),
    prisma.post.count(),
    prisma.facility.count(),
    prisma.report.count({ where: { status: 'PENDING' } }),
    prisma.mythSubmission.count({ where: { status: 'PENDING' } }),
    prisma.proReferral.count({ where: { status: 'PENDING' } }),
  ]);

  return {
    users: {
      total: users,
      newThisWeek,
      suspended,
      byRole: toCounts(byRole, 'role'),
      byAgeBand: toCounts(byAgeBand, 'ageBand'),
      byGender: toCounts(byGender, 'gender'),
    },
    content: { categories, articles, courses, publishedCourses, myths, communitySpaces: spaces, posts, facilities },
    waiting: { reports: pendingReports, mythSubmissions: pendingSubmissions, referrals: pendingReferrals },
  };
}

function parseDate(value, field) {
  if (value === undefined) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw httpError(400, 'INVALID_INPUT', `${field} must be a date (e.g. 2026-11-23)`);
  return date;
}

/** Who changed what and when, newest first. */
export async function listAuditLog({ adminId, action, targetType, targetId, from, to, skip, take } = {}) {
  const where = {};
  if (adminId !== undefined) {
    if (!isUuid(adminId)) throw httpError(400, 'INVALID_INPUT', 'adminId must be a valid id');
    where.adminId = adminId;
  }
  if (action) where.action = { startsWith: action };
  if (targetType) where.targetType = targetType;
  if (targetId) where.targetId = targetId;
  const gte = parseDate(from, 'from');
  const lte = parseDate(to, 'to');
  if (gte || lte) where.createdAt = { ...(gte ? { gte } : {}), ...(lte ? { lte } : {}) };

  const [entries, total] = await prisma.$transaction([
    prisma.adminAction.findMany({
      where,
      include: { admin: { select: { id: true, alias: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.adminAction.count({ where }),
  ]);
  return { entries, total };
}
