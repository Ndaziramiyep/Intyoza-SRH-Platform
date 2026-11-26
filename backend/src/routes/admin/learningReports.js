import { Router } from 'express';
import { handle } from '../../lib/route.js';
import { getReport, exportReport } from '../../services/learningReports.service.js';

// Learning Hub reports (ADMIN only).
// Filters: ?category= (id or slug) &course= (id or slug) &from=&to= (YYYY-MM-DD) &ageGroup= &gender= &district=
export const learningReportsRouter = Router();

learningReportsRouter.get('/reports', handle(async (req, res) => {
  res.json(await getReport(req.query));
}));

learningReportsRouter.get('/reports/export', handle(async (req, res) => {
  const file = await exportReport(req.query);
  const day = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="intyoza-learning-report-${day}.xlsx"`);
  res.send(file);
}));
