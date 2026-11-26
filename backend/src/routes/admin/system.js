import { Router } from 'express';
import { paging } from '../../lib/httpError.js';
import { getStats, listAuditLog } from '../../services/system.service.js';

// Dashboard totals and the audit log
export const systemRouter = Router();

systemRouter.get('/stats', async (req, res, next) => {
  try {
    res.json(await getStats());
  } catch (err) { next(err); }
});

// ?adminId=&action=(prefix, e.g. "user.")&targetType=&targetId=&from=&to=&page=&limit=
systemRouter.get('/audit-log', async (req, res, next) => {
  try {
    const { page, limit, skip, take } = paging(req.query, 50);
    const { adminId, action, targetType, targetId, from, to } = req.query;
    const { entries, total } = await listAuditLog({ adminId, action, targetType, targetId, from, to, skip, take });
    res.json({ entries, total, page, limit });
  } catch (err) { next(err); }
});
