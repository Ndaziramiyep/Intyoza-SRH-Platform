import { Router } from 'express';
import passport from '../lib/passport.js';
import { authRequired } from '../middleware/auth.js';
import { signAccessToken } from '../lib/jwt.js';
import {
  registerUser,
  loginUser,
  updateProfile,
  sanitizeUser, // <-- Import the security fix
} from '../services/auth.service.js';
import { config } from '../config.js';
import { getAccess } from '../lib/audience.js';
import { rateLimit } from '../middleware/rateLimit.js';
import {
  requestPasswordReset,
  checkResetToken,
  resetPassword,
  changeOwnPassword,
  removeOwnPassword,
} from '../services/password.service.js';

export const authRouter = Router();

// Standard Auth
authRouter.post('/register', async (req, res, next) => {
  try {
    const { email, password, ageBand, gender, district, language } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Email and password are required', requestId: req.id } });
    }
    const result = await registerUser({ email, password, ageBand, gender, district, language });
    res.status(201).json(result);
  } catch (err) { next(err); }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Email and password are required', requestId: req.id } });
    }
    const result = await loginUser(email, password);
    res.json(result);
  } catch (err) { next(err); }
});

authRouter.get('/me', authRequired, async (req, res, next) => {
  try {
    // access: what the user can see (by age level and gender), so the app can hide blocked sections and topics
    const { ageBand, gender, sections, hiddenCategoryIds } = await getAccess(req.user);
    res.json({ user: sanitizeUser(req.user), access: { ageBand, gender, sections, hiddenCategoryIds } });
  } catch (err) { next(err); }
});

authRouter.patch('/profile', authRequired, async (req, res, next) => {
  try {
    const { fullName, name, phone, alias, ageBand, gender, district, language } = req.body || {};
    const user = await updateProfile(req.user.id, {
      // `name` is the old field name, still accepted so existing clients keep working.
      fullName: fullName !== undefined ? fullName : name,
      phone,
      alias,
      ageBand,
      gender,
      district,
      language,
    });
    res.json({ user });
  } catch (err) { next(err); }
});

// --- PASSWORDS ---

const forgotLimit = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, name: 'password reset' });
const resetLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, name: 'password reset' });

// Body: { email }. Always the same answer, so it cannot be used to find out who has an account.
authRouter.post('/forgot-password', forgotLimit, (req, res) => {
  // Not awaited: answering at once also hides (by timing) whether an email was sent.
  requestPasswordReset(req.body?.email).catch((err) => req.log?.error?.({ err }, 'forgot-password failed'));
  res.json({ message: 'If an account uses this email, a reset link has been sent. It is valid for 30 minutes.' });
});

// For the reset page: is the link from the email still valid? Body: { token }
// (POST, not GET with the token in the URL, so the token never appears in request logs.)
authRouter.post('/reset-password/check', resetLimit, async (req, res, next) => {
  try {
    res.json(await checkResetToken(req.body?.token));
  } catch (err) { next(err); }
});

// Body: { token, newPassword }. Logs out every session: the user logs in again with the new password.
authRouter.post('/reset-password', resetLimit, async (req, res, next) => {
  try {
    const { token, newPassword } = req.body || {};
    await resetPassword(token, newPassword);
    res.json({ message: 'Password changed. Please log in with your new password.' });
  } catch (err) { next(err); }
});

// Body: { currentPassword, newPassword } (currentPassword not needed for a Google-only account setting its first password).
// Returns a new token: other sessions are logged out.
authRouter.patch('/password', authRequired, async (req, res, next) => {
  try {
    const { token } = await changeOwnPassword(req.user, req.body || {});
    res.json({ message: 'Password changed', token });
  } catch (err) { next(err); }
});

// Body: { currentPassword }. Removes the password; only allowed when the account can log in with Google.
authRouter.delete('/password', authRequired, async (req, res, next) => {
  try {
    const { token } = await removeOwnPassword(req.user, req.body || {});
    res.json({ message: 'Password removed. Log in with Google from now on.', token });
  } catch (err) { next(err); }
});

// --- GOOGLE OAUTH ROUTES ---
// 1. Redirect to Google
authRouter.get(
  '/google',
  passport.authenticate('google', { scope: ['profile', 'email'], session: false })
);

// 2. Google Callback
authRouter.get(
  '/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: '/login' }),
  (req, res) => {
    try {
      const user = req.user;
      const frontendUrl = config.corsOrigin || 'http://localhost:5173';
      if (user.disabledAt) return res.redirect(`${frontendUrl}/login?error=ACCOUNT_SUSPENDED`);
      const token = signAccessToken(user);
      res.redirect(`${frontendUrl}/auth/success?token=${token}`);
    } catch (err) {
      res.status(500).json({ error: { code: 'OAUTH_ERROR', message: 'Failed to generate token', requestId: req.id } });
    }
  }
);