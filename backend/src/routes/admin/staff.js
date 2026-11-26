import { Router } from 'express';
import { aiDataAdminRouter } from './aiData.js';
import { learningStaffRouter } from './learningStaff.js';

// Admin routes that other staff roles can also use (HEALTH_REVIEWER, TRANSLATOR).
// Mounted on /admin BEFORE the ADMIN-only router. Every route here declares its own roles with allow(...);
// a request that matches no route here goes on to the ADMIN-only router, so nothing existing gets looser.
export const staffRouter = Router();

staffRouter.use(aiDataAdminRouter); // /ai/...
staffRouter.use(learningStaffRouter); // GET /courses, /courses/:id, /lessons/:id; PUT /lessons/:id/translations/:language
