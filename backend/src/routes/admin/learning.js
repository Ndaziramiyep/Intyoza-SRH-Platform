import { Router } from 'express';
import { logAdminAction } from '../../lib/audit.js';
import { articleMedia } from '../../middleware/upload.js';
import {
  createCategory,
  listCategoriesAdmin,
  getCategoryAdmin,
  updateCategory,
  deleteCategory,
  createArticle,
  getAllArticles,
  getArticleAdmin,
  updateArticle,
  deleteArticle,
  getArticleLearners,
} from '../../services/learning.service.js';

// Learning Hub: categories (topics) and articles
export const learningAdminRouter = Router();

// --- Categories ---

learningAdminRouter.get('/learning/categories', async (req, res, next) => {
  try {
    const categories = await listCategoriesAdmin();
    res.json({ categories });
  } catch (err) { next(err); }
});

// Body: { slug, nameEn, nameRw, icon?, order?, visible?, ageGroups?, genders? }
learningAdminRouter.post('/learning/categories', async (req, res, next) => {
  try {
    const category = await createCategory(req.body || {});
    await logAdminAction(req, { action: 'category.create', targetType: 'Category', targetId: category.id, changes: req.body });
    res.status(201).json({ category });
  } catch (err) { next(err); }
});

learningAdminRouter.get('/learning/categories/:id', async (req, res, next) => {
  try {
    const category = await getCategoryAdmin(req.params.id);
    res.json({ category });
  } catch (err) { next(err); }
});

// Body (all optional): { slug, nameEn, nameRw, descriptionEn, descriptionRw, icon, order, visible, ageGroups, genders }
learningAdminRouter.patch('/learning/categories/:id', async (req, res, next) => {
  try {
    const category = await updateCategory(req.params.id, req.body || {});
    await logAdminAction(req, { action: 'category.update', targetType: 'Category', targetId: category.id, changes: req.body });
    res.json({ category });
  } catch (err) { next(err); }
});

// ?force=true also deletes the category's articles. Always refused while it has courses.
learningAdminRouter.delete('/learning/categories/:id', async (req, res, next) => {
  try {
    const force = req.query.force === 'true';
    await deleteCategory(req.params.id, { force });
    await logAdminAction(req, { action: 'category.delete', targetType: 'Category', targetId: req.params.id, changes: { force } });
    res.json({ message: 'Category deleted' });
  } catch (err) { next(err); }
});

// --- Articles ---

// JSON, or multipart/form-data with one optional "media" file (image or video)
learningAdminRouter.post('/learning/articles', articleMedia, async (req, res, next) => {
  try {
    const article = await createArticle(req.body, req.file);
    await logAdminAction(req, { action: 'article.create', targetType: 'Article', targetId: article.id, changes: req.body });
    res.status(201).json({ article });
  } catch (err) { next(err); }
});

// All articles, including unpublished ones, with learner counts
learningAdminRouter.get('/learning/articles', async (req, res, next) => {
  try {
    const articles = await getAllArticles();
    res.json({ articles });
  } catch (err) { next(err); }
});

learningAdminRouter.get('/learning/articles/:id', async (req, res, next) => {
  try {
    const article = await getArticleAdmin(req.params.id);
    res.json({ article });
  } catch (err) { next(err); }
});

// JSON, or multipart/form-data with one optional "media" file (image or video)
learningAdminRouter.patch('/learning/articles/:id', articleMedia, async (req, res, next) => {
  try {
    const article = await updateArticle(req.params.id, req.body, req.file);
    await logAdminAction(req, { action: 'article.update', targetType: 'Article', targetId: article.id, changes: req.body });
    res.json({ article });
  } catch (err) { next(err); }
});

learningAdminRouter.delete('/learning/articles/:id', async (req, res, next) => {
  try {
    await deleteArticle(req.params.id);
    await logAdminAction(req, { action: 'article.delete', targetType: 'Article', targetId: req.params.id });
    res.json({ message: 'Article deleted' });
  } catch (err) { next(err); }
});

// People learning a given article
learningAdminRouter.get('/learning/articles/:id/learners', async (req, res, next) => {
  try {
    const result = await getArticleLearners(req.params.id);
    res.json(result);
  } catch (err) { next(err); }
});
