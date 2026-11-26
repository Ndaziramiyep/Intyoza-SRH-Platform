import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import {
  getCategories,
  getArticles,
  getArticleById,
  startArticle,
  completeArticle,
  getMyLearning,
} from '../services/learning.service.js';

export const learningRouter = Router();

learningRouter.get('/categories', async (req, res, next) => {
  try {
    const categories = await getCategories(req.access);
    res.json({ categories });
  } catch (err) {
    next(err);
  }
});

learningRouter.get('/articles', async (req, res, next) => {
  try {
    const { categoryId, language, isLowData } = req.query;
    const articles = await getArticles({
      access: req.access,
      categoryId,
      language,
      isLowData: isLowData === 'true' ? true : isLowData === 'false' ? false : undefined
    });
    res.json({ articles });
  } catch (err) {
    next(err);
  }
});

learningRouter.get('/articles/:id', async (req, res, next) => {
  try {
    const article = await getArticleById(req.params.id, req.access);
    res.json({ article });
  } catch (err) {
    next(err);
  }
});

// --- Learner progress (signed-in users) ---

learningRouter.post('/articles/:id/start', authRequired, async (req, res, next) => {
  try {
    const progress = await startArticle(req.user.id, req.params.id, req.access);
    res.json({ progress });
  } catch (err) {
    next(err);
  }
});

learningRouter.post('/articles/:id/complete', authRequired, async (req, res, next) => {
  try {
    const progress = await completeArticle(req.user.id, req.params.id, req.access);
    res.json({ progress });
  } catch (err) {
    next(err);
  }
});

learningRouter.get('/my-progress', authRequired, async (req, res, next) => {
  try {
    const progress = await getMyLearning(req.user.id);
    res.json({ progress });
  } catch (err) {
    next(err);
  }
});
