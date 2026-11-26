import { config } from '../../config.js';

const LANGS = new Set(['rw', 'en']);

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

export async function transcribeAudio({ audio, contentType, lang = 'rw' } = {}) {
  if (!audio || !audio.length) {
    throw fail(400, 'INVALID_INPUT', 'Send the recorded audio as the request body');
  }

  const language = LANGS.has(String(lang).toLowerCase()) ? String(lang).toLowerCase() : 'rw';
  const headers = { 'Content-Type': contentType || 'application/octet-stream' };
  if (config.aiServiceKey) headers['X-API-Key'] = config.aiServiceKey;

  let res;
  try {
    res = await fetch(`${config.aiServiceUrl}/api/transcribe?lang=${language}`, {
      method: 'POST',
      headers,
      body: audio,
      signal: AbortSignal.timeout(config.aiTimeoutMs),
    });
  } catch (error) {
    const cause =
      error?.cause?.code ||
      error?.cause?.message ||
      error?.name ||
      error?.message ||
      'unknown';
    console.error(`[intyoza-ai] transcribe fetch failed ${config.aiServiceUrl}: ${cause}`);
    throw fail(503, 'AI_UNAVAILABLE', 'The voice service is not reachable right now');
  }

  if (res.status === 422) {
    throw fail(422, 'AUDIO_UNREADABLE', 'The recording could not be read. Please try again.');
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    console.error(`[intyoza-ai] /api/transcribe -> HTTP ${res.status}: ${detail.slice(0, 300)}`);
    throw fail(503, 'AI_UNAVAILABLE', 'The voice service is not reachable right now');
  }

  const data = await res.json();
  return {
    text: String(data.text || '').trim(),
    language: data.language || language,
    seconds: data.seconds ?? null,
  };
}