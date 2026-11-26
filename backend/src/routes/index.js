import { Router } from 'express';
import { authRouter } from './auth.js';
import { aiRouter } from './ai.js';
import { learningRouter } from './learning.js';
import { adminRouter } from './admin.js';
import { mythsRouter } from './myths.js';
import { facilitiesRouter } from './facilities.js';
import { communityRouter } from './community.js';
import { professionalsRouter } from './professionals.js';
import { aiDataRouter } from './aiData.js';
import { learnRouter } from './learn.js';
import { authOptional } from '../middleware/auth.js';
import { requireSection } from '../middleware/ageAccess.js';

export const apiRouter = Router();

apiRouter.get('/', (req, res) => {
  res.json({ name: 'Intyoza API', version: 'v1' });
});

apiRouter.use('/auth', authRouter);
apiRouter.use('/ai', aiRouter);
// Sections an admin can turn off per age level (see /admin/age-policies)
apiRouter.use('/learning', authOptional, requireSection('LEARNING'), learningRouter);
// Learning Hub courses (learner side)
apiRouter.use('/learn', authOptional, requireSection('LEARNING'), learnRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/myths', authOptional, requireSection('MYTHS'), mythsRouter);
apiRouter.use('/facilities', authOptional, requireSection('HEALTH_CONNECT'), facilitiesRouter);
apiRouter.use('/community', communityRouter);
apiRouter.use('/professionals', professionalsRouter);
// Only for the deployed AI service (X-API-Key)
apiRouter.use('/ai-data', aiDataRouter);