import { config } from '../../config.js';
import { logger } from '../logger.js';

// Calls from the backend to the deployed AI service (AI_SERVICE_URL, X-API-Key = AI_SERVICE_KEY).
// The backend never assumes the AI service is up: every call has a timeout and never throws.

function headers(extra = {}) {
  return { ...(config.aiServiceKey ? { 'X-API-Key': config.aiServiceKey } : {}), ...extra };
}

function reasonOf(error) {
  return error?.cause?.code || error?.cause?.message || error?.name || error?.message || 'unknown';
}

/**
 * GET {AI_SERVICE_URL}/health.
 * Returns { reachable: true, status, ...health } or { reachable: false, reason }.
 */
export async function getHealth({ fetchImpl = fetch, baseUrl = config.aiServiceUrl, timeoutMs = Math.min(config.aiTimeoutMs, 5000) } = {}) {
  try {
    const res = await fetchImpl(`${baseUrl}/health`, { headers: headers(), signal: AbortSignal.timeout(timeoutMs) });
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) return { reachable: false, reason: `HTTP ${res.status}` };
    return { reachable: true, status: res.status, health: body };
  } catch (error) {
    return { reachable: false, reason: reasonOf(error) };
  }
}

/**
 * POST {AI_SERVICE_URL}/admin/reload, so the AI service downloads the new export.
 * Returns { ok: true, ... } or { ok: false, reason }. Never throws: the publish is saved either way.
 */
export async function reload({ version, fetchImpl = fetch, baseUrl = config.aiServiceUrl, timeoutMs = config.aiTimeoutMs } = {}) {
  try {
    const res = await fetchImpl(`${baseUrl}/admin/reload`, {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ version }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, 'AI service reload refused');
      return { ok: false, reason: `HTTP ${res.status}` };
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return { ok: true, status: res.status, ...(body && typeof body === 'object' ? { response: body } : {}) };
  } catch (error) {
    const reason = reasonOf(error);
    logger.warn({ reason }, 'AI service reload failed');
    return { ok: false, reason };
  }
}
