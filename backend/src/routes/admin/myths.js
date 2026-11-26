import { Router } from 'express';
import { paging } from '../../lib/httpError.js';
import { logAdminAction } from '../../lib/audit.js';
import {
  listSubmissions,
  answerSubmission,
  deleteSubmission,
  publishSubmission,
  listMythsAdmin,
  getMythAdmin,
  createMyth,
  updateMyth,
  deleteMyth,
} from '../../services/myths.service.js';

export const mythsAdminRouter = Router();

// --- Myths sent in by users (before /myths/:id so "submissions" is not read as an id) ---

// ?status=PENDING or ANSWERED
mythsAdminRouter.get('/myths/submissions', async (req, res, next) => {
  try {
    const submissions = await listSubmissions({ status: req.query.status });
    res.json({ submissions });
  } catch (err) { next(err); }
});

// Answer a user's myth: is it true or not, and why. Body: { verdict, response }
mythsAdminRouter.patch('/myths/submissions/:id', async (req, res, next) => {
  try {
    const { verdict, response } = req.body || {};
    const submission = await answerSubmission(req.params.id, req.user.id, { verdict, response });
    await logAdminAction(req, { action: 'mythSubmission.answer', targetType: 'MythSubmission', targetId: req.params.id, changes: { verdict } });
    res.json({ submission });
  } catch (err) { next(err); }
});

mythsAdminRouter.delete('/myths/submissions/:id', async (req, res, next) => {
  try {
    await deleteSubmission(req.params.id);
    await logAdminAction(req, { action: 'mythSubmission.delete', targetType: 'MythSubmission', targetId: req.params.id });
    res.json({ message: 'Myth submission deleted' });
  } catch (err) { next(err); }
});

// Make an answered submission a public myth. Body (all optional): { mythText, factText, language, sources, ageGroups, genders }
mythsAdminRouter.post('/myths/submissions/:id/publish', async (req, res, next) => {
  try {
    const myth = await publishSubmission(req.params.id, req.user.id, req.body || {});
    await logAdminAction(req, { action: 'myth.create', targetType: 'Myth', targetId: myth.id, changes: { fromSubmission: req.params.id } });
    res.status(201).json({ myth });
  } catch (err) { next(err); }
});

// --- Myths ---

// ?language=&q=&ageGroup=&gender=&page=&limit=
mythsAdminRouter.get('/myths', async (req, res, next) => {
  try {
    const { page, limit, skip, take } = paging(req.query);
    const { language, q, ageGroup, gender } = req.query;
    const { myths, total } = await listMythsAdmin({ language, q, ageGroup, gender, skip, take });
    res.json({ myths, total, page, limit });
  } catch (err) { next(err); }
});

// Body: { language, mythText, factText, sources?, ageGroups?, genders? }
mythsAdminRouter.post('/myths', async (req, res, next) => {
  try {
    const myth = await createMyth(req.body || {}, req.user.id);
    await logAdminAction(req, { action: 'myth.create', targetType: 'Myth', targetId: myth.id, changes: req.body });
    res.status(201).json({ myth });
  } catch (err) { next(err); }
});

mythsAdminRouter.get('/myths/:id', async (req, res, next) => {
  try {
    const myth = await getMythAdmin(req.params.id);
    res.json({ myth });
  } catch (err) { next(err); }
});

mythsAdminRouter.patch('/myths/:id', async (req, res, next) => {
  try {
    const myth = await updateMyth(req.params.id, req.body || {});
    await logAdminAction(req, { action: 'myth.update', targetType: 'Myth', targetId: myth.id, changes: req.body });
    res.json({ myth });
  } catch (err) { next(err); }
});

mythsAdminRouter.delete('/myths/:id', async (req, res, next) => {
  try {
    await deleteMyth(req.params.id);
    await logAdminAction(req, { action: 'myth.delete', targetType: 'Myth', targetId: req.params.id });
    res.json({ message: 'Myth deleted' });
  } catch (err) { next(err); }
});
