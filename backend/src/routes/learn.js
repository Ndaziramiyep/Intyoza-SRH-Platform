import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { handle } from '../lib/route.js';
import { listCourses, getCourse, startCourse, getLesson, markLessonDone, listCertificates } from '../services/learn.service.js';

// /api/v1/learn: Learning Hub courses for learners. Guests can browse; starting and finishing lessons needs a login.
// Only published courses the user may see (gender and age); lessons are always the published version.
export const learnRouter = Router();

const who = (req) => ({ access: req.access, userId: req.user?.id || null });

learnRouter.get('/courses', handle(async (req, res) => {
  res.json({ courses: await listCourses(who(req)) });
}));

learnRouter.get('/courses/:slug', handle(async (req, res) => {
  res.json({ course: await getCourse(req.params.slug, who(req)) });
}));

learnRouter.post('/courses/:slug/start', authRequired, handle(async (req, res) => {
  res.json({ enrollment: await startCourse(req.params.slug, who(req)) });
}));

learnRouter.get('/lessons/:id', handle(async (req, res) => {
  res.json({ lesson: await getLesson(req.params.id, who(req)) });
}));

learnRouter.post('/lessons/:id/done', authRequired, handle(async (req, res) => {
  res.json(await markLessonDone(req.params.id, who(req)));
}));

learnRouter.get('/certificates', authRequired, handle(async (req, res) => {
  res.json({ certificates: await listCertificates(req.user.id) });
}));
