import { Router } from 'express';
import { handle } from '../lib/route.js';
import { requireServiceKey } from '../middleware/serviceKey.js';
import { exportData, receiveUnanswered, setDocumentStatus } from '../services/aiData.service.js';

// /api/v1/ai-data/...: only for the deployed AI service (X-API-Key = AI_SERVICE_KEY), never a user login.
export const aiDataRouter = Router();

aiDataRouter.use(requireServiceKey);

// Published questions with their phrasings, and the documents to index
aiDataRouter.get('/export', handle(async (req, res) => {
  res.json(await exportData());
}));

// Body: { items: [{ key, text, language, date: YYYY-MM-DD }] }, at most 500. The text is never logged.
aiDataRouter.post('/unanswered', handle(async (req, res) => {
  res.json(await receiveUnanswered(req.body || {}));
}));

// Body: { status: INDEXED | FAILED }
aiDataRouter.patch('/documents/:id', handle(async (req, res) => {
  res.json({ document: await setDocumentStatus(req.params.id, req.body || {}) });
}));
