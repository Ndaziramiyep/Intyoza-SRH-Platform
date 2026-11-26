import { config } from '../../config.js';

function unavailable(cause) {
  const err = new Error(
    cause
      ? `AI service at ${config.aiServiceUrl} is not reachable: ${cause}`
      : `AI service at ${config.aiServiceUrl} is not reachable`
  );
  err.status = 503;
  err.code = 'AI_UNAVAILABLE';
  return err;
}

async function call(path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (config.aiServiceKey) headers['X-API-Key'] = config.aiServiceKey;

  let res;
  try {
    res = await fetch(`${config.aiServiceUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(config.aiTimeoutMs),
    });
  } catch (error) {
    // Only connection-level failures land here:
    // ECONNREFUSED, ENOTFOUND, TLS error, or AbortSignal.timeout (TimeoutError).
    const cause =
      error?.cause?.code ||
      error?.cause?.message ||
      error?.name ||
      error?.message ||
      'unknown';
    console.error(`[intyoza-ai] fetch failed ${config.aiServiceUrl}${path}: ${cause}`);
    throw unavailable(cause);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(`[intyoza-ai] ${path} -> HTTP ${res.status}: ${detail.slice(0, 300)}`);
    throw unavailable(`HTTP ${res.status}`);
  }

  return res;
}

export const intyozaProvider = {
  name: 'intyoza',

  async generate({
    message = '',
    suggestion = false,
    conversationId,   // kept for future /generate support
    history = [],      // the conversation before this message, oldest first
    ageBand,
    profile = {},      // kept for future /generate support
  } = {}) {
    // The deployed intyoza_srh server exposes /api/chat (both services do). The history goes with the
    // message, so a follow-up ("yes, where?") is answered with the question before it.
    const turns = history.slice(-10).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      content: String(h.content ?? '').slice(0, 1000),
    }));
    const body = suggestion ? { title: message } : { message };
    if (turns.length) body.history = turns;
    if (ageBand) body.ageBand = ageBand;
    const res = await call('/api/chat', body);
    const data = await res.json().catch(() => ({}));
    const safe = data.type === 'safe';

    return {
      reply: data.answer,
      escalate: safe,
      escalateReason: safe ? data.intent : null,
      sources: data.source ? [data.source] : [],
      type: data.type,
      title: data.title ?? null,
      topic: data.topic ?? null,
      suggestions: data.suggestions ?? [],
      disclaimer: data.disclaimer ?? null,
      bestGuess: Boolean(data.best_guess),
      confidence: data.confidence ?? null,
    };
  },
};