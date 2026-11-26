import express, { Router } from 'express';
import { authOptional, authRequired } from '../middleware/auth.js';
import { requireSection } from '../middleware/ageAccess.js';
import { processChatMessage } from '../services/ai.service.js';
import { transcribeAudio } from '../lib/ai/transcribe.js';
import { config } from '../config.js';
import { listSessions, getSessionMessages, deleteSession } from '../services/chats.service.js';

export const aiRouter = Router();

// ai health
aiRouter.get('/health', async (req, res) => {
  const started = Date.now();
  try {
    const r = await fetch(`${config.aiServiceUrl}/health`, {
      signal: AbortSignal.timeout(5000),
    });
    const body = await r.text();
    res.json({
      ok: r.ok,
      url: config.aiServiceUrl,
      upstreamStatus: r.status,
      upstreamBody: body.slice(0, 2000),
      ms: Date.now() - started,
    });
  } catch (err) {
    res.json({
      ok: false,
      url: config.aiServiceUrl,
      error: err?.cause?.code || err?.cause?.message || err?.name || err?.message || String(err),
      ms: Date.now() - started,
    });
  }
});

// Chat (Allows Guests)
aiRouter.post('/chat', authOptional, requireSection('AI_CHAT'), async (req, res, next) => {
  try {
    const { message, sessionId, suggestion, history } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({
        error: { code: 'INVALID_INPUT', message: 'message is required', requestId: req.id },
      });
    }
    const result = await processChatMessage({
      user: req.user || null,
      sessionId,
      message,
      language: req.user?.language || 'EN',
      suggestion: suggestion === true,
      // Guests only: their last messages, since nothing is saved for them (accounts use the saved chat).
      history: req.user ? [] : history,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

// Transcribe (Requires Login)
aiRouter.post(
  '/transcribe',
  authRequired,
  requireSection('AI_CHAT'),
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '10mb' }),
  async (req, res, next) => {
    try {
      const result = await transcribeAudio({
        audio: Buffer.isBuffer(req.body) ? req.body : null,
        contentType: req.get('Content-Type'),
        lang: req.query.lang,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);
// --- The user's saved chats (login required; only the user's own chats) ---

aiRouter.get('/sessions', authRequired, async (req, res, next) => {
  try {
    res.json(await listSessions(req.user.id, req.query));
  } catch (err) {
    next(err);
  }
});

aiRouter.get('/sessions/:id/messages', authRequired, async (req, res, next) => {
  try {
    res.json(await getSessionMessages(req.params.id, req.user.id));
  } catch (err) {
    next(err);
  }
});

aiRouter.delete('/sessions/:id', authRequired, async (req, res, next) => {
  try {
    await deleteSession(req.params.id, req.user.id);
    res.json({ message: 'Chat deleted' });
  } catch (err) {
    next(err);
  }
});
