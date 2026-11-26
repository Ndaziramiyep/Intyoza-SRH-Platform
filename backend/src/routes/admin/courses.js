import { Router } from 'express';
import { logAdminAction } from '../../lib/audit.js';
import { handle } from '../../lib/route.js';
import { singleFile } from '../../middleware/upload.js';
import {
  createCourse,
  updateCourse,
  putCourseTranslation,
  deleteCourseTranslation,
  setCourseStatus,
  deleteCourse,
  reorderLessons,
  createLesson,
  updateLesson,
  deleteLesson,
  deleteLessonTranslation,
  createMediaAsset,
} from '../../services/courses.service.js';
import { submitLesson, publishLesson, listVersions, restoreVersion } from '../../services/lessonReview.service.js';
import { listCategories, createCategory, updateCategory, removeCategory, reorderCategories } from '../../services/categories.service.js';

// Learning Hub admin (ADMIN only): categories, courses, lessons, media.
// The routes health reviewers and translators also use (GET courses and lessons, translations, review) are in learningStaff.js.
export const coursesAdminRouter = Router();

const log = (req, action, targetType, targetId, changes) => logAdminAction(req, { action, targetType, targetId, changes });

const MB = 1024 * 1024;
const mediaUpload = singleFile({
  field: 'file',
  types: {
    'image/jpeg': 'IMAGE',
    'image/png': 'IMAGE',
    'image/webp': 'IMAGE',
    'image/gif': 'IMAGE',
    'audio/mpeg': 'AUDIO',
    'audio/mp4': 'AUDIO',
    'audio/x-m4a': 'AUDIO',
    'audio/aac': 'AUDIO',
    'audio/ogg': 'AUDIO',
    'audio/wav': 'AUDIO',
    'audio/webm': 'AUDIO',
    'video/mp4': 'VIDEO',
    'video/webm': 'VIDEO',
    'video/quicktime': 'VIDEO',
  },
  maxBytes: { IMAGE: 10 * MB, AUDIO: 25 * MB, VIDEO: 100 * MB },
});

// --- Categories (/admin/categories; /admin/learning/categories keeps working on the same table) ---

coursesAdminRouter.get('/categories', handle(async (req, res) => {
  res.json({ categories: await listCategories() });
}));

// Body: { slug?, names: { EN, RW, FR? }, descriptions?, icon?, visible?, order?, ageGroups?, genders? }
coursesAdminRouter.post('/categories', handle(async (req, res) => {
  const category = await createCategory(req.body || {});
  await log(req, 'category.create', 'Category', category.id, req.body);
  res.status(201).json({ category });
}));

// Body: { ids }. Before /categories/:id so "order" is not read as an id
coursesAdminRouter.put('/categories/order', handle(async (req, res) => {
  const categories = await reorderCategories(req.body?.ids);
  await log(req, 'category.order', 'Category', null, { ids: req.body?.ids });
  res.json({ categories });
}));

coursesAdminRouter.put('/categories/:id', handle(async (req, res) => {
  const category = await updateCategory(req.params.id, req.body || {});
  await log(req, 'category.update', 'Category', category.id, req.body);
  res.json({ category });
}));

coursesAdminRouter.delete('/categories/:id', handle(async (req, res) => {
  await removeCategory(req.params.id);
  await log(req, 'category.delete', 'Category', req.params.id);
  res.json({ message: 'Category deleted' });
}));

// --- Courses ---

// Body: { categoryId, slug?, translations?: { EN: { title, description, whatYouLearn }, RW…, FR… }, coverUrl?, youtubeUrl?,
//         ageGroups?, genders?, givesCertificate?, order? }
coursesAdminRouter.post('/courses', handle(async (req, res) => {
  const course = await createCourse(req.body || {});
  await log(req, 'course.create', 'Course', course.id, req.body);
  res.status(201).json({ course });
}));

// PUT (spec) and PATCH (PR 3) do the same: only the fields sent are changed
const saveCourse = handle(async (req, res) => {
  const course = await updateCourse(req.params.id, req.body || {});
  await log(req, 'course.update', 'Course', course.id, req.body);
  res.json({ course });
});
coursesAdminRouter.put('/courses/:id', saveCourse);
coursesAdminRouter.patch('/courses/:id', saveCourse);

// Body: { status: DRAFT | PUBLISHED }
coursesAdminRouter.patch('/courses/:id/status', handle(async (req, res) => {
  const course = await setCourseStatus(req.params.id, req.body?.status);
  await log(req, 'course.status', 'Course', course.id, { status: course.status });
  res.json({ course });
}));

// ?confirm=true deletes it even when learners started it
coursesAdminRouter.delete('/courses/:id', handle(async (req, res) => {
  const confirm = req.query.confirm === 'true';
  await deleteCourse(req.params.id, { confirm });
  await log(req, 'course.delete', 'Course', req.params.id, { confirm });
  res.json({ message: 'Course deleted' });
}));

// Body: { title, description?, whatYouLearn? }. language: EN | RW | FR
coursesAdminRouter.put('/courses/:id/translations/:language', handle(async (req, res) => {
  const course = await putCourseTranslation(req.params.id, req.params.language, req.body || {});
  await log(req, 'course.translation', 'Course', course.id, { language: req.params.language });
  res.json({ course });
}));

coursesAdminRouter.delete('/courses/:id/translations/:language', handle(async (req, res) => {
  const course = await deleteCourseTranslation(req.params.id, req.params.language);
  await log(req, 'course.translation.delete', 'Course', course.id, { language: req.params.language });
  res.json({ course });
}));

// --- Lessons ---

// Body: { type: ARTICLE | AUDIO | VIDEO | MYTH_FACT | QUIZ, order?, minutes? }. Added at the end.
coursesAdminRouter.post('/courses/:id/lessons', handle(async (req, res) => {
  const lesson = await createLesson(req.params.id, req.body || {});
  await log(req, 'lesson.create', 'Lesson', lesson.id, { courseId: req.params.id, ...req.body });
  res.status(201).json({ lesson });
}));

// Body: { ids }: every lesson of the course, in the new order
coursesAdminRouter.put('/courses/:id/lessons/order', handle(async (req, res) => {
  const course = await reorderLessons(req.params.id, req.body?.ids);
  await log(req, 'lesson.order', 'Course', course.id, { ids: req.body?.ids });
  res.json({ course });
}));

// Body (all optional): { type, order, minutes, mediaId | null, youtubeUrl | null, title, body, transcript, subtitlesUrl, questions }
const saveLesson = handle(async (req, res) => {
  const lesson = await updateLesson(req.params.id, req.body || {});
  await log(req, 'lesson.update', 'Lesson', lesson.id, req.body);
  res.json({ lesson });
});
coursesAdminRouter.put('/lessons/:id', saveLesson);
coursesAdminRouter.patch('/lessons/:id', saveLesson);

// ?confirm=true deletes it even when learners have progress on it
coursesAdminRouter.delete('/lessons/:id', handle(async (req, res) => {
  const confirm = req.query.confirm === 'true';
  await deleteLesson(req.params.id, { confirm });
  await log(req, 'lesson.delete', 'Lesson', req.params.id, { confirm });
  res.json({ message: 'Lesson deleted' });
}));

coursesAdminRouter.delete('/lessons/:id/translations/:language', handle(async (req, res) => {
  const lesson = await deleteLessonTranslation(req.params.id, req.params.language);
  await log(req, 'lesson.translation.delete', 'Lesson', lesson.id, { language: req.params.language });
  res.json({ lesson });
}));

// --- Review and publishing (the review itself is in learningStaff.js, for health reviewers) ---

// DRAFT / CHANGES_REQUESTED → IN_REVIEW when complete; else 422 NOT_READY with the list in error.details
coursesAdminRouter.post('/lessons/:id/submit', handle(async (req, res) => {
  const lesson = await submitLesson(req.params.id);
  await log(req, 'lesson.submit', 'Lesson', lesson.id);
  res.json({ lesson });
}));

// Only APPROVED: saves a numbered snapshot learners see; a course that is now ready is published too
coursesAdminRouter.post('/lessons/:id/publish', handle(async (req, res) => {
  const result = await publishLesson(req.params.id, req.user.id);
  await log(req, 'lesson.publish', 'Lesson', req.params.id, { version: result.version, coursePublished: result.coursePublished });
  res.json(result);
}));

coursesAdminRouter.get('/lessons/:id/versions', handle(async (req, res) => {
  res.json({ versions: await listVersions(req.params.id) });
}));

// Copies a snapshot back as a new DRAFT (needs review again)
coursesAdminRouter.post('/lessons/:id/versions/:version/restore', handle(async (req, res) => {
  const lesson = await restoreVersion(req.params.id, req.params.version);
  await log(req, 'lesson.restore', 'Lesson', lesson.id, { version: req.params.version });
  res.json({ lesson });
}));

// --- Media: multipart "file": image (10 MB), audio (25 MB) or video (100 MB). Use the id as a lesson's mediaId. ---

coursesAdminRouter.post('/media', mediaUpload, handle(async (req, res) => {
  const media = await createMediaAsset(req.file, req.user.id);
  await log(req, 'media.upload', 'MediaAsset', media.id, { kind: media.kind, sizeBytes: media.sizeBytes });
  res.status(201).json({ media });
}));
