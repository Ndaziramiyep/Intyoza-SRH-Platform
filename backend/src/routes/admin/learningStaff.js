import { Router } from 'express';
import { logAdminAction } from '../../lib/audit.js';
import { allow, handle } from '../../lib/route.js';
import { listCourses, getCourse, getLesson, putLessonTranslation } from '../../services/courses.service.js';
import { listReviews, reviewLesson, listTranslationQueue } from '../../services/lessonReview.service.js';

// Learning Hub routes open to staff roles (mounted in the staff router). Each route declares its roles.
export const learningStaffRouter = Router();

const ALL_STAFF = allow('ADMIN', 'HEALTH_REVIEWER', 'TRANSLATOR');
const TRANSLATE = allow('ADMIN', 'TRANSLATOR');
const log = (req, action, targetType, targetId, changes) => logAdminAction(req, { action, targetType, targetId, changes });

// ?category= (id or slug), ?status=
learningStaffRouter.get('/courses', ALL_STAFF, handle(async (req, res) => {
  res.json({ courses: await listCourses({ category: req.query.category, categoryId: req.query.categoryId, status: req.query.status }) });
}));

learningStaffRouter.get('/courses/:id', ALL_STAFF, handle(async (req, res) => {
  res.json({ course: await getCourse(req.params.id) });
}));

learningStaffRouter.get('/lessons/:id', ALL_STAFF, handle(async (req, res) => {
  res.json({ lesson: await getLesson(req.params.id) });
}));

// Body: { title, body?, transcript?, subtitlesUrl?, questions? }. language: EN | RW | FR (translators: RW and FR only)
learningStaffRouter.put('/lessons/:id/translations/:language', TRANSLATE, handle(async (req, res) => {
  const lesson = await putLessonTranslation(req.params.id, req.params.language, req.body || {}, req.user);
  await log(req, 'lesson.translation', 'Lesson', lesson.id, { language: req.params.language });
  res.json({ lesson });
}));

// --- Review and translation queues ---

// Lessons IN_REVIEW, oldest first (isEdit = change to a published lesson)
learningStaffRouter.get('/reviews', allow('HEALTH_REVIEWER', 'ADMIN'), handle(async (req, res) => {
  res.json({ lessons: await listReviews() });
}));

// Health reviewer only. Body: { decision: APPROVED | CHANGES_REQUESTED, comment } (comment required to send back)
learningStaffRouter.post('/lessons/:id/review', allow('HEALTH_REVIEWER'), handle(async (req, res) => {
  const lesson = await reviewLesson(req.params.id, req.body || {}, req.user.id);
  await log(req, 'lesson.review', 'Lesson', lesson.id, { decision: req.body?.decision });
  res.json({ lesson });
}));

// Lessons whose RW or FR text is missing or older than the English text
learningStaffRouter.get('/translations', TRANSLATE, handle(async (req, res) => {
  res.json({ lessons: await listTranslationQueue() });
}));
