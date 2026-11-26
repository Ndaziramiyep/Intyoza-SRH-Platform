import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { requireSection } from '../middleware/ageAccess.js';
import { requireRole } from '../middleware/requireRole.js';
import {
  getSpaces, createSpace, joinSpace, leaveSpace, getMySpaces,
  getPosts, createPost,
  getComments, createComment,
  reportContent,
} from '../services/community.service.js';

export const communityRouter = Router();

// Require login to access the community at all
communityRouter.use(authRequired, requireSection('COMMUNITY'));

// spaces
communityRouter.get('/spaces', async (req, res, next) => {
  try {
    const spaces = await getSpaces(req.access, req.user.id);
    res.json({ spaces });
  } catch (err) {
    next(err);
  }
});

// Groups the user joined
communityRouter.get('/spaces/mine', async (req, res, next) => {
  try {
    res.json({ spaces: await getMySpaces(req.user.id, req.access) });
  } catch (err) {
    next(err);
  }
});

// Join (safe to repeat); 403 AGE_RESTRICTED if the group is not for the user
communityRouter.post('/spaces/:spaceId/join', async (req, res, next) => {
  try {
    res.json({ membership: await joinSpace(req.params.spaceId, req.user.id, req.access) });
  } catch (err) {
    next(err);
  }
});

// Leave
communityRouter.delete('/spaces/:spaceId/join', async (req, res, next) => {
  try {
    await leaveSpace(req.params.spaceId, req.user.id);
    res.json({ message: 'You left the group' });
  } catch (err) {
    next(err);
  }
});

// Only staff create spaces. Body: { name, description, imageUrl?, isModerated?, moderatorId?, ageGroups?, genders? }
communityRouter.post('/spaces', requireRole('ADMIN', 'MODERATOR'), async (req, res, next) => {
  try {
    const space = await createSpace(req.body || {});
    res.status(201).json({ space });
  } catch (err) {
    next(err);
  }
});

// posts
communityRouter.get('/spaces/:spaceId/posts', async (req, res, next) => {
  try {
    const posts = await getPosts(req.params.spaceId, req.access);
    res.json({ posts });
  } catch (err) {
    next(err);
  }
});

communityRouter.post('/spaces/:spaceId/posts', async (req, res, next) => {
  try {
    const post = await createPost({
      access: req.access,
      spaceId: req.params.spaceId,
      userId: req.user.id,
      content: req.body.content,
    });
    res.status(201).json({ post });
  } catch (err) {
    next(err);
  }
});

// comments
communityRouter.get('/posts/:postId/comments', async (req, res, next) => {
  try {
    const comments = await getComments(req.params.postId, req.access);
    res.json({ comments });
  } catch (err) {
    next(err);
  }
});

communityRouter.post('/posts/:postId/comments', async (req, res, next) => {
  try {
    const comment = await createComment({
      access: req.access,
      postId: req.params.postId,
      userId: req.user.id,
      content: req.body.content,
    });
    res.status(201).json({ comment });
  } catch (err) {
    next(err);
  }
});

// reports
communityRouter.post('/report', async (req, res, next) => {
  try {
    const { postId, commentId, reason } = req.body;
    const report = await reportContent({
      reporterId: req.user.id,
      postId,
      commentId,
      reason,
    });
    res.status(201).json({ report });
  } catch (err) {
    next(err);
  }
});