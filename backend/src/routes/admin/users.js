import { Router } from 'express';
import { paging } from '../../lib/httpError.js';
import { logAdminAction } from '../../lib/audit.js';
import {
  listUsers,
  getUserDetail,
  createUser,
  updateUser,
  setUserRole,
  setUserStatus,
  deleteUser,
} from '../../services/users.service.js';
import { adminSendReset, adminSetTemporaryPassword, adminRemovePassword } from '../../services/password.service.js';

export const usersRouter = Router();

// ?q=(email or alias)&role=&ageBand=&gender=&district=&status=active|suspended&page=&limit=
// Without page and limit every matching user is returned (as before), so the current admin screen keeps working.
usersRouter.get('/users', async (req, res, next) => {
  try {
    const paged = req.query.page !== undefined || req.query.limit !== undefined;
    const { page, limit, skip, take } = paged ? paging(req.query) : { page: 1, limit: null };
    const { q, role, ageBand, gender, district, status } = req.query;
    const { users, total } = await listUsers({ q, role, ageBand, gender, district, status, skip, take });
    res.json({ users, total, page, limit });
  } catch (err) { next(err); }
});

// Body: { email, password, role?, alias?, fullName?, phone?, ageBand?, gender?, district?, language? }
usersRouter.post('/users', async (req, res, next) => {
  try {
    const user = await createUser(req.body || {});
    await logAdminAction(req, { action: 'user.create', targetType: 'User', targetId: user.id, changes: req.body });
    res.status(201).json({ user });
  } catch (err) { next(err); }
});

// Includes the private fullName and phone: every view is written to the audit log.
usersRouter.get('/users/:id', async (req, res, next) => {
  try {
    const user = await getUserDetail(req.params.id);
    await logAdminAction(req, { action: 'user.view', targetType: 'User', targetId: user.id });
    res.json({ user });
  } catch (err) { next(err); }
});

// Body (all optional): { email, alias, fullName, phone, ageBand, gender, district, language }
usersRouter.patch('/users/:id', async (req, res, next) => {
  try {
    const user = await updateUser(req.user, req.params.id, req.body || {});
    await logAdminAction(req, { action: 'user.update', targetType: 'User', targetId: user.id, changes: req.body });
    res.json({ user });
  } catch (err) { next(err); }
});

// Body: { role: USER | MODERATOR | ADMIN | HEALTH_REVIEWER | TRANSLATOR }
usersRouter.patch('/users/:id/role', async (req, res, next) => {
  try {
    const user = await setUserRole(req.user, req.params.id, req.body?.role);
    await logAdminAction(req, { action: 'user.role', targetType: 'User', targetId: user.id, changes: { role: user.role } });
    res.json({ user });
  } catch (err) { next(err); }
});

// Body: { suspended: true | false }
usersRouter.patch('/users/:id/status', async (req, res, next) => {
  try {
    const user = await setUserStatus(req.user, req.params.id, req.body?.suspended);
    await logAdminAction(req, {
      action: user.disabledAt ? 'user.suspend' : 'user.unsuspend',
      targetType: 'User',
      targetId: user.id,
    });
    res.json({ user });
  } catch (err) { next(err); }
});

usersRouter.delete('/users/:id', async (req, res, next) => {
  try {
    await deleteUser(req.user, req.params.id);
    await logAdminAction(req, { action: 'user.delete', targetType: 'User', targetId: req.params.id });
    res.json({ message: 'User deleted' });
  } catch (err) { next(err); }
});

// --- Passwords of other users ---

// Emails the user a reset link
usersRouter.post('/users/:id/password-reset', async (req, res, next) => {
  try {
    await adminSendReset(req.user, req.params.id);
    await logAdminAction(req, { action: 'user.password.sendReset', targetType: 'User', targetId: req.params.id });
    res.json({ message: 'Reset link sent. It is valid for 30 minutes.' });
  } catch (err) { next(err); }
});

// Body: { temporaryPassword }. The user must change it at their next login.
usersRouter.put('/users/:id/password', async (req, res, next) => {
  try {
    await adminSetTemporaryPassword(req.user, req.params.id, req.body?.temporaryPassword);
    await logAdminAction(req, { action: 'user.password.setTemporary', targetType: 'User', targetId: req.params.id });
    res.json({ message: 'Temporary password set. The user must change it at their next login.' });
  } catch (err) { next(err); }
});

// Removes the password and logs the user out. They log in again with Google or "forgot password".
usersRouter.delete('/users/:id/password', async (req, res, next) => {
  try {
    await adminRemovePassword(req.user, req.params.id);
    await logAdminAction(req, { action: 'user.password.remove', targetType: 'User', targetId: req.params.id });
    res.json({ message: 'Password removed. The user was logged out.' });
  } catch (err) { next(err); }
});
