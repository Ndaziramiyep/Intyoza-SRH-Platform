import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { getMyths, submitMyth, getMySubmissions } from '../services/myths.service.js';

export const mythsRouter = Router();

// get myths
mythsRouter.get('/', async (req, res, next) => {
  try {
    const { language } = req.query;
    const myths = await getMyths({ language, access: req.access });
    res.json({ myths });
  } catch (err) {
    next(err);
  }
});

// send a myth for the admin team to check
mythsRouter.post('/submissions', authRequired, async (req, res, next) => {
  try {
    const { mythText, language } = req.body || {};
    const submission = await submitMyth(req.user.id, { mythText, language });
    res.status(201).json({ submission });
  } catch (err) {
    next(err);
  }
});

// my sent myths, with the admin's answer once there is one
mythsRouter.get('/submissions/mine', authRequired, async (req, res, next) => {
  try {
    const submissions = await getMySubmissions(req.user.id);
    res.json({ submissions });
  } catch (err) {
    next(err);
  }
});
