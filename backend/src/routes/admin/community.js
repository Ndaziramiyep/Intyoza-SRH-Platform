import { Router } from 'express';
import { paging } from '../../lib/httpError.js';
import { logAdminAction } from '../../lib/audit.js';
import {
  listSpacesAdmin,
  createSpace,
  updateSpace,
  deleteSpace,
  getSpaceUsers,
  listPostsAdmin,
  hidePost,
  deletePost,
  hideComment,
  deleteComment,
  listReports,
  updateReportStatus,
} from '../../services/community.service.js';

// Community groups (spaces), posts, comments and reports
export const communityAdminRouter = Router();

const log = (req, action, targetType, targetId, changes) => logAdminAction(req, { action, targetType, targetId, changes });
const readHidden = (body) => (body?.hidden === undefined ? true : body.hidden);

// --- Spaces ---

// Every space, whoever it is for
communityAdminRouter.get('/community/spaces', async (req, res, next) => {
  try {
    res.json({ spaces: await listSpacesAdmin() });
  } catch (err) { next(err); }
});

// Body: { name, description, imageUrl?, isModerated?, moderatorId?, ageGroups?, genders? }
communityAdminRouter.post('/community/spaces', async (req, res, next) => {
  try {
    const space = await createSpace(req.body || {});
    await log(req, 'space.create', 'CommunitySpace', space.id, req.body);
    res.status(201).json({ space });
  } catch (err) { next(err); }
});

// Body (all optional): { name, description, imageUrl, isModerated, moderatorId, ageGroups, genders }. [] = everyone
communityAdminRouter.patch('/community/spaces/:spaceId', async (req, res, next) => {
  try {
    const space = await updateSpace(req.params.spaceId, req.body || {});
    await log(req, 'space.update', 'CommunitySpace', space.id, req.body);
    res.json({ space });
  } catch (err) { next(err); }
});

// Deletes the space with its posts and comments
communityAdminRouter.delete('/community/spaces/:spaceId', async (req, res, next) => {
  try {
    await deleteSpace(req.params.spaceId);
    await log(req, 'space.delete', 'CommunitySpace', req.params.spaceId);
    res.json({ message: 'Community space deleted successfully' });
  } catch (err) { next(err); }
});

// Users who posted or commented in the space
communityAdminRouter.get('/community/spaces/:spaceId/users', async (req, res, next) => {
  try {
    res.json({ users: await getSpaceUsers(req.params.spaceId) });
  } catch (err) { next(err); }
});

// All posts including hidden ones. ?hidden=true|false&page=&limit=
communityAdminRouter.get('/community/spaces/:spaceId/posts', async (req, res, next) => {
  try {
    const { page, limit, skip, take } = paging(req.query);
    const hidden = req.query.hidden === 'true' ? true : req.query.hidden === 'false' ? false : undefined;
    const { posts, total } = await listPostsAdmin(req.params.spaceId, { hidden, skip, take });
    res.json({ posts, total, page, limit });
  } catch (err) { next(err); }
});

// --- Posts and comments ---

// Body (optional): { hidden: true | false }. Without a body the post is hidden (as before).
communityAdminRouter.patch('/community/posts/:postId/hide', async (req, res, next) => {
  try {
    const post = await hidePost(req.params.postId, readHidden(req.body));
    await log(req, post.isHidden ? 'post.hide' : 'post.unhide', 'Post', post.id);
    res.json({ post });
  } catch (err) { next(err); }
});

communityAdminRouter.delete('/community/posts/:postId', async (req, res, next) => {
  try {
    await deletePost(req.params.postId);
    await log(req, 'post.delete', 'Post', req.params.postId);
    res.json({ message: 'Post deleted' });
  } catch (err) { next(err); }
});

// Body (optional): { hidden: true | false }
communityAdminRouter.patch('/community/comments/:commentId/hide', async (req, res, next) => {
  try {
    const comment = await hideComment(req.params.commentId, readHidden(req.body));
    await log(req, comment.isHidden ? 'comment.hide' : 'comment.unhide', 'Comment', comment.id);
    res.json({ comment });
  } catch (err) { next(err); }
});

communityAdminRouter.delete('/community/comments/:commentId', async (req, res, next) => {
  try {
    await deleteComment(req.params.commentId);
    await log(req, 'comment.delete', 'Comment', req.params.commentId);
    res.json({ message: 'Comment deleted' });
  } catch (err) { next(err); }
});

// --- Reports ---

// ?status=PENDING (default) | RESOLVED | DISMISSED | ALL
communityAdminRouter.get('/community/reports', async (req, res, next) => {
  try {
    res.json({ reports: await listReports({ status: req.query.status }) });
  } catch (err) { next(err); }
});

// Body: { status: RESOLVED | DISMISSED | PENDING }
communityAdminRouter.patch('/community/reports/:reportId', async (req, res, next) => {
  try {
    const report = await updateReportStatus(req.params.reportId, req.body?.status);
    await log(req, 'report.status', 'Report', report.id, { status: report.status });
    res.json({ report });
  } catch (err) { next(err); }
});
