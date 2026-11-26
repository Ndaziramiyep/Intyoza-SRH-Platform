import { Router } from 'express';
import { authRequired } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { accountRouter } from './admin/account.js';
import { usersRouter } from './admin/users.js';
import { accessRouter } from './admin/access.js';
import { learningAdminRouter } from './admin/learning.js';
import { coursesAdminRouter } from './admin/courses.js';
import { mythsAdminRouter } from './admin/myths.js';
import { communityAdminRouter } from './admin/community.js';
import { servicesAdminRouter } from './admin/services.js';
import { systemRouter } from './admin/system.js';
import { staffRouter } from './admin/staff.js';
import { learningReportsRouter } from './admin/learningReports.js';

// Everything under /api/v1/admin. Every change is written to the audit log.
export const adminRouter = Router();

adminRouter.use(authRequired);
// Routes open to other staff roles too (HEALTH_REVIEWER, TRANSLATOR), each with its own roles
adminRouter.use(staffRouter);
// Everything below: admins only
adminRouter.use(requireRole('ADMIN'));

adminRouter.use(accountRouter); // /me: the admin's own profile and password
adminRouter.use(usersRouter); // /users: view, create, edit, suspend, delete, passwords
adminRouter.use(accessRouter); // /age-policies, /audience: who can see what
adminRouter.use(learningAdminRouter); // /learning/categories, /learning/articles
adminRouter.use(coursesAdminRouter); // /categories, /courses, /lessons, /media
adminRouter.use(learningReportsRouter); // /reports, /reports/export (Learning Hub)
adminRouter.use(mythsAdminRouter); // /myths, /myths/submissions
adminRouter.use(communityAdminRouter); // /community: spaces, posts, comments, reports
adminRouter.use(servicesAdminRouter); // /facilities, /facility-services, /referrals
adminRouter.use(systemRouter); // /stats, /audit-log
