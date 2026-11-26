import { Router } from 'express';
import { logAdminAction } from '../../lib/audit.js';
import { adminView, updateOwnProfile, deleteOwnAccount } from '../../services/users.service.js';
import { changeOwnPassword, removeOwnPassword } from '../../services/password.service.js';

// The signed-in admin's own account
export const accountRouter = Router();

accountRouter.get('/me', (req, res) => {
  res.json({ user: adminView(req.user) });
});

// Body (all optional): { fullName, phone, alias, district, language, ageBand, gender, email, currentPassword }
// currentPassword is needed to change the email when the account has a password.
accountRouter.patch('/me', async (req, res, next) => {
  try {
    const user = await updateOwnProfile(req.user, req.body || {});
    await logAdminAction(req, { action: 'me.update', targetType: 'User', targetId: req.user.id, changes: req.body });
    res.json({ user });
  } catch (err) { next(err); }
});

// Body: { currentPassword, newPassword }. Returns a new token (other sessions are logged out).
accountRouter.patch('/me/password', async (req, res, next) => {
  try {
    const { token } = await changeOwnPassword(req.user, req.body || {});
    await logAdminAction(req, { action: 'me.password.change', targetType: 'User', targetId: req.user.id });
    res.json({ message: 'Password changed', token });
  } catch (err) { next(err); }
});

// Body: { currentPassword }. Only when the account can also log in with Google.
accountRouter.delete('/me/password', async (req, res, next) => {
  try {
    const { token } = await removeOwnPassword(req.user, req.body || {});
    await logAdminAction(req, { action: 'me.password.remove', targetType: 'User', targetId: req.user.id });
    res.json({ message: 'Password removed. Log in with Google from now on.', token });
  } catch (err) { next(err); }
});

// Body: { password } (or { confirm: "DELETE" } for a Google-only account). Refused for the last admin.
accountRouter.delete('/me', async (req, res, next) => {
  try {
    await deleteOwnAccount(req.user, req.body || {});
    await logAdminAction(req, { action: 'me.delete', targetType: 'User', targetId: req.user.id, changes: { email: req.user.email }, adminId: null });
    res.json({ message: 'Your account was deleted' });
  } catch (err) { next(err); }
});
