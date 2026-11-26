import { Router } from 'express';
import { config } from '../../config.js';
import { logAdminAction } from '../../lib/audit.js';
import { allow, handle } from '../../lib/route.js';
import { singleFile } from '../../middleware/upload.js';
import {
  getStatus,
  listQuestions,
  getQuestion,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  addPhrasing,
  deletePhrasing,
  listDocuments,
  createDocument,
  deleteDocument,
  listUnanswered,
  reviewUnanswered,
  publish,
  reloadNow,
} from '../../services/aiData.service.js';

// /api/v1/admin/ai/...: AI data management. Mounted in the staff router (per-route roles).
// ADMIN can do everything; HEALTH_REVIEWER can edit questions and review unanswered ones, but not delete or publish.
export const aiDataAdminRouter = Router();

const STAFF = allow('ADMIN', 'HEALTH_REVIEWER');
const ADMIN = allow('ADMIN');
const log = (req, action, targetType, targetId, changes) => logAdminAction(req, { action, targetType, targetId, changes });

const documentUpload = singleFile({
  field: 'file',
  types: { 'application/pdf': 'document', 'text/plain': 'document' },
  maxBytes: { document: config.aiDocumentMaxMb * 1024 * 1024 },
});

aiDataAdminRouter.get('/ai/status', STAFF, handle(async (req, res) => {
  res.json(await getStatus());
}));

// --- Questions ---

aiDataAdminRouter.get('/ai/questions', STAFF, handle(async (req, res) => {
  res.json(await listQuestions(req.query));
}));

aiDataAdminRouter.post('/ai/questions', STAFF, handle(async (req, res) => {
  const question = await createQuestion(req.body || {}, req.user.id);
  await log(req, 'ai.question.create', 'AiQuestion', question.id, req.body);
  res.status(201).json({ question });
}));

aiDataAdminRouter.get('/ai/questions/:id', STAFF, handle(async (req, res) => {
  res.json({ question: await getQuestion(req.params.id) });
}));

aiDataAdminRouter.patch('/ai/questions/:id', STAFF, handle(async (req, res) => {
  const question = await updateQuestion(req.params.id, req.body || {}, req.user.id);
  await log(req, 'ai.question.update', 'AiQuestion', question.id, req.body);
  res.json({ question });
}));

aiDataAdminRouter.delete('/ai/questions/:id', ADMIN, handle(async (req, res) => {
  await deleteQuestion(req.params.id);
  await log(req, 'ai.question.delete', 'AiQuestion', req.params.id);
  res.json({ message: 'Question deleted' });
}));

aiDataAdminRouter.post('/ai/questions/:id/phrasings', STAFF, handle(async (req, res) => {
  const phrasing = await addPhrasing(req.params.id, req.body || {});
  await log(req, 'ai.phrasing.create', 'AiPhrasing', phrasing.id, { questionId: req.params.id, ...req.body });
  res.status(201).json({ phrasing });
}));

aiDataAdminRouter.delete('/ai/phrasings/:id', STAFF, handle(async (req, res) => {
  await deletePhrasing(req.params.id);
  await log(req, 'ai.phrasing.delete', 'AiPhrasing', req.params.id);
  res.json({ message: 'Phrasing deleted' });
}));

// --- Documents ---

aiDataAdminRouter.get('/ai/documents', STAFF, handle(async (req, res) => {
  res.json({ documents: await listDocuments({ status: req.query.status }) });
}));

// multipart/form-data: file (PDF or TXT), title, source, sourceUrl?, language (EN | RW)
aiDataAdminRouter.post('/ai/documents', ADMIN, documentUpload, handle(async (req, res) => {
  const document = await createDocument(req.body || {}, req.file, req.user.id);
  await log(req, 'ai.document.create', 'AiDocument', document.id, { title: document.title, source: document.source, language: document.language });
  res.status(201).json({ document });
}));

aiDataAdminRouter.delete('/ai/documents/:id', ADMIN, handle(async (req, res) => {
  await deleteDocument(req.params.id);
  await log(req, 'ai.document.delete', 'AiDocument', req.params.id);
  res.json({ message: 'Document deleted' });
}));

// --- Unanswered questions ---

// ?status=NEW (default) | ADDED_AS_QUESTION | … | ALL, &page=&limit=
aiDataAdminRouter.get('/ai/unanswered', STAFF, handle(async (req, res) => {
  res.json(await listUnanswered(req.query));
}));

aiDataAdminRouter.patch('/ai/unanswered/:id', STAFF, handle(async (req, res) => {
  const item = await reviewUnanswered(req.params.id, req.body || {}, req.user.id);
  await log(req, 'ai.unanswered.review', 'AiUnanswered', item.id, { status: item.status, linkedQuestionId: item.linkedQuestionId });
  res.json({ item });
}));

// --- Publish ---

aiDataAdminRouter.post('/ai/publish', ADMIN, handle(async (req, res) => {
  const result = await publish(req.user.id);
  await log(req, 'ai.publish', 'AiDataVersion', '1', { version: result.version, published: result.published, reload: result.reload.ok });
  res.json(result);
}));

// Ask the AI service to download the published data again (no new version), e.g. after it was down during a Publish
aiDataAdminRouter.post('/ai/reload', ADMIN, handle(async (req, res) => {
  const result = await reloadNow();
  await log(req, 'ai.reload', 'AiDataVersion', '1', { version: result.version, ok: result.reload.ok });
  res.json(result);
}));
