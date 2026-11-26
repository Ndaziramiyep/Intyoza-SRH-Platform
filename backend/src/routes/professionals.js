import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { requireSection } from '../middleware/ageAccess.js';
import { createReferral, getUserReferrals } from '../services/professionals.service.js';

export const professionalsRouter = Router();

professionalsRouter.use(authRequired, requireSection('PROFESSIONALS'));

// creating professionalreferals
professionalsRouter.post('/referrals', async (req, res, next) => {
  try {
    const { contactMethod, topic, callback, phone } = req.body || {};
    const referral = await createReferral({
      userId: req.user.id,
      contactMethod,
      topic,
      callback,
      phone,
    });
    res.status(201).json({ referral });
  } catch (err) {
    next(err);
  }
});

// get professionals referrals
professionalsRouter.get('/referrals', async (req, res, next) => {
  try {
    const referrals = await getUserReferrals(req.user.id);
    res.json({ referrals });
  } catch (err) {
    next(err);
  }
});