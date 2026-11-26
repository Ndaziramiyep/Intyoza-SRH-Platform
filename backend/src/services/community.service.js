import { prisma } from '../lib/db.js';
import { audienceWhere, ageRestricted, canSeeAudience, validateAudience } from '../lib/audience.js';
import { httpError, isUuid } from '../lib/httpError.js';

const NAME_MAX = 100;
const DESCRIPTION_MAX = 1000;
const REPORT_STATUSES = ['PENDING', 'RESOLVED', 'DISMISSED'];
const MODERATOR = { select: { id: true, alias: true, email: true } };

function notFound(what) {
  return httpError(404, 'NOT_FOUND', `${what} not found`);
}

// Throws unless the user may see this space (tagged with ageGroups and genders; empty = everyone).
async function assertSpaceVisible(spaceId, access) {
  if (!access || access.unrestricted) return;
  const space = await prisma.communitySpace.findUnique({ where: { id: String(spaceId) }, select: { ageGroups: true, genders: true } }).catch(() => null);
  if (!space) throw notFound('Space');
  if (!canSeeAudience(access, space)) throw ageRestricted();
}

async function assertPostVisible(postId, access) {
  if (!access || access.unrestricted) return;
  const post = await prisma.post.findUnique({ where: { id: String(postId) }, select: { space: { select: { ageGroups: true, genders: true } } } }).catch(() => null);
  if (!post) throw notFound('Post');
  if (!canSeeAudience(access, post.space)) throw ageRestricted();
}

/** Checks the space fields sent by an admin or moderator. On create, name and description are required. */
async function spaceData(body = {}, { create = false } = {}) {
  const data = validateAudience(body);
  for (const [field, max] of [['name', NAME_MAX], ['description', DESCRIPTION_MAX]]) {
    if (body[field] !== undefined || create) {
      const text = typeof body[field] === 'string' ? body[field].trim() : '';
      if (!text || text.length > max) throw httpError(400, 'INVALID_INPUT', `${field} is required and must be at most ${max} characters`);
      data[field] = text;
    }
  }
  if (body.imageUrl !== undefined) {
    if (body.imageUrl !== null && body.imageUrl !== '' && !(typeof body.imageUrl === 'string' && /^https:\/\/\S+$/.test(body.imageUrl))) {
      throw httpError(400, 'INVALID_INPUT', 'imageUrl must be an https link');
    }
    data.imageUrl = body.imageUrl || null;
  }
  if (body.isModerated !== undefined) {
    if (typeof body.isModerated !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'isModerated must be true or false');
    data.isModerated = body.isModerated;
  }
  if (body.moderatorId !== undefined) {
    if (body.moderatorId === null || body.moderatorId === '') data.moderatorId = null;
    else {
      const moderator = isUuid(body.moderatorId)
        ? await prisma.user.findUnique({ where: { id: body.moderatorId }, select: { role: true } })
        : null;
      if (!moderator) throw httpError(400, 'INVALID_INPUT', 'moderatorId does not match any user');
      if (moderator.role === 'USER') throw httpError(400, 'INVALID_INPUT', 'The moderator must have the MODERATOR or ADMIN role');
      data.moderatorId = body.moderatorId;
    }
  }
  return data;
}

async function findSpace(id) {
  if (!isUuid(id)) throw notFound('Space');
  const space = await prisma.communitySpace.findUnique({ where: { id } });
  if (!space) throw notFound('Space');
  return space;
}

// --- SPACES ---
const presentSpace = ({ members, _count, ...space }) => ({
  ...space,
  _count: { posts: _count.posts },
  memberCount: _count.members,
  ...(members ? { isMember: members.length > 0 } : {}),
});

/** Spaces the user may see. With userId, each space says whether the user joined it (isMember). */
export async function getSpaces(access, userId) {
  const spaces = await prisma.communitySpace.findMany({
    where: audienceWhere(access),
    orderBy: { name: 'asc' },
    include: {
      moderator: MODERATOR,
      _count: { select: { posts: true, members: true } },
      ...(userId ? { members: { where: { userId }, select: { id: true } } } : {}),
    },
  });
  return spaces.map(presentSpace);
}

/** Join a group (safe to repeat). 403 AGE_RESTRICTED when the group is not for the user. */
export async function joinSpace(spaceId, userId, access) {
  const space = await findSpace(spaceId);
  if (access && !access.unrestricted && !canSeeAudience(access, space)) throw ageRestricted();
  const membership = await prisma.communityMembership.upsert({
    where: { userId_spaceId: { userId, spaceId } },
    create: { userId, spaceId },
    update: {},
    select: { spaceId: true, joinedAt: true },
  });
  return membership;
}

/** Leave a group (safe to repeat). */
export async function leaveSpace(spaceId, userId) {
  await findSpace(spaceId);
  await prisma.communityMembership.deleteMany({ where: { userId, spaceId } });
}

/** Groups the user joined that are still for them. */
export async function getMySpaces(userId, access) {
  const spaces = await prisma.communitySpace.findMany({
    where: { ...audienceWhere(access), members: { some: { userId } } },
    orderBy: { name: 'asc' },
    include: { moderator: MODERATOR, _count: { select: { posts: true, members: true } }, members: { where: { userId }, select: { id: true, joinedAt: true } } },
  });
  return spaces.map((space) => ({ ...presentSpace(space), joinedAt: space.members[0]?.joinedAt ?? null }));
}

/** Body: { name, description, imageUrl?, isModerated?, moderatorId?, ageGroups?, genders? } */
export async function createSpace(body = {}) {
  return prisma.communitySpace.create({ data: await spaceData(body, { create: true }), include: { moderator: MODERATOR } });
}

/** Every space, whoever it is for, with post counts (admin). */
export async function listSpacesAdmin() {
  return prisma.communitySpace.findMany({
    orderBy: { name: 'asc' },
    include: { moderator: MODERATOR, _count: { select: { posts: true } } },
  });
}

/** Only the allowed fields are changed (name, description, imageUrl, isModerated, moderatorId, ageGroups, genders). */
export async function updateSpace(id, body = {}) {
  await findSpace(id);
  const data = await spaceData(body);
  if (!Object.keys(data).length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  return prisma.communitySpace.update({ where: { id }, data, include: { moderator: MODERATOR } });
}

/** Deletes the space with all its posts and comments. */
export async function deleteSpace(id) {
  await findSpace(id);
  return prisma.communitySpace.delete({ where: { id } });
}

// Users who have a post or a comment in this space
export async function getSpaceUsers(spaceId) {
  await findSpace(spaceId);
  return prisma.user.findMany({
    where: {
      OR: [
        { posts: { some: { spaceId } } },
        { comments: { some: { post: { spaceId } } } }
      ]
    },
    select: {
      id: true,
      email: true,
      alias: true,
      role: true,
      createdAt: true,
      _count: { select: { posts: { where: { spaceId } }, comments: { where: { post: { spaceId } } } } }
    }
  });
}

// --- POSTS & COMMENTS ---
export async function getPosts(spaceId, access) {
  await assertSpaceVisible(spaceId, access);
  return prisma.post.findMany({
    where: { spaceId, isHidden: false },
    include: {
      user: { select: { id: true, alias: true } },
      _count: { select: { comments: true, reports: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
}

/** All posts of a space for the admin, hidden ones included. `hidden`: true = only hidden, false = only visible. */
export async function listPostsAdmin(spaceId, { hidden, skip, take } = {}) {
  await findSpace(spaceId);
  const where = { spaceId, ...(hidden === undefined ? {} : { isHidden: hidden }) };
  const [posts, total] = await prisma.$transaction([
    prisma.post.findMany({
      where,
      include: { user: { select: { id: true, alias: true } }, _count: { select: { comments: true, reports: true } } },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.post.count({ where }),
  ]);
  return { posts, total };
}

export async function createPost({ access, spaceId, userId, content }) {
  await assertSpaceVisible(spaceId, access);
  return prisma.post.create({
    data: { spaceId, userId, content },
  });
}

export async function deletePost(postId) {
  if (!isUuid(postId) || !(await prisma.post.findUnique({ where: { id: postId }, select: { id: true } }))) throw notFound('Post');
  return prisma.post.delete({ where: { id: postId } });
}

export async function getComments(postId, access) {
  await assertPostVisible(postId, access);
  return prisma.comment.findMany({
    where: { postId, isHidden: false },
    include: {
      user: { select: { id: true, alias: true } },
    },
    orderBy: { createdAt: 'asc' },
  });
}

export async function createComment({ access, postId, userId, content }) {
  await assertPostVisible(postId, access);
  return prisma.comment.create({
    data: { postId, userId, content },
  });
}

export async function deleteComment(commentId) {
  if (!isUuid(commentId) || !(await prisma.comment.findUnique({ where: { id: commentId }, select: { id: true } }))) {
    throw notFound('Comment');
  }
  return prisma.comment.delete({ where: { id: commentId } });
}

// --- MODERATION ---
export async function reportContent({ reporterId, postId, commentId, reason }) {
  if (!postId && !commentId) {
    throw httpError(400, 'INVALID_INPUT', 'Must report either a post or a comment');
  }

  return prisma.report.create({
    data: { reporterId, postId, commentId, reason },
  });
}

/** Hides (true, the default) or shows again (false) a post. Hidden posts stay in the database. */
export async function hidePost(postId, hidden = true) {
  if (typeof hidden !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'hidden must be true or false');
  if (!isUuid(postId) || !(await prisma.post.findUnique({ where: { id: postId }, select: { id: true } }))) throw notFound('Post');
  return prisma.post.update({ where: { id: postId }, data: { isHidden: hidden } });
}

/** Hides (true, the default) or shows again (false) a comment. */
export async function hideComment(commentId, hidden = true) {
  if (typeof hidden !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'hidden must be true or false');
  if (!isUuid(commentId) || !(await prisma.comment.findUnique({ where: { id: commentId }, select: { id: true } }))) {
    throw notFound('Comment');
  }
  return prisma.comment.update({ where: { id: commentId }, data: { isHidden: hidden } });
}

/** Reports, newest first. status: PENDING (default) | RESOLVED | DISMISSED | ALL */
export async function listReports({ status = 'PENDING' } = {}) {
  if (status !== 'ALL' && !REPORT_STATUSES.includes(status)) {
    throw httpError(400, 'INVALID_INPUT', `status must be one of ${[...REPORT_STATUSES, 'ALL'].join(', ')}`);
  }
  return prisma.report.findMany({
    where: status === 'ALL' ? {} : { status },
    include: { post: true, comment: true, reporter: { select: { alias: true, email: true } } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function updateReportStatus(reportId, status) {
  if (!REPORT_STATUSES.includes(status)) throw httpError(400, 'INVALID_INPUT', `status must be one of ${REPORT_STATUSES.join(', ')}`);
  if (!isUuid(reportId) || !(await prisma.report.findUnique({ where: { id: reportId }, select: { id: true } }))) {
    throw notFound('Report');
  }
  return prisma.report.update({ where: { id: reportId }, data: { status } });
}
