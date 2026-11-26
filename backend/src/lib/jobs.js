import { config } from '../config.js';
import { logger } from './logger.js';
import { cleanupUnanswered, syncAiService } from '../services/aiData.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Deletes unanswered AI questions not asked again for AI_UNANSWERED_RETENTION_DAYS days (default 90). */
export async function runDailyCleanup() {
  try {
    const deleted = await cleanupUnanswered(config.aiUnansweredRetentionDays);
    logger.info({ deleted, days: config.aiUnansweredRetentionDays }, 'Old unanswered AI questions deleted');
    return deleted;
  } catch (err) {
    logger.error({ err }, 'Daily cleanup failed');
    return null;
  }
}

/**
 * If a Publish happened while the AI service was down or asleep, the AI service reports an older dataVersion once
 * it is back: ask it to reload. Logs only when something happens.
 */
export async function runAiSync() {
  const result = await syncAiService();
  if (result.action === 'reload') {
    logger.info({ from: result.from, to: result.to, ok: result.reload?.ok, reason: result.reload?.reason }, 'AI service had old data: reload requested');
  }
  return result;
}

/**
 * Runs the cleanup when the server starts, then every 24 hours while it is awake,
 * and the AI data check every AI_SYNC_INTERVAL_MIN minutes (default 10; 0 = off).
 */
export function startDailyJobs() {
  const timers = [];
  void runDailyCleanup();
  timers.push(setInterval(() => void runDailyCleanup(), DAY_MS));

  if (config.aiSyncIntervalMin > 0) {
    setTimeout(() => void runAiSync(), 60_000).unref(); // first check a minute after start
    timers.push(setInterval(() => void runAiSync(), config.aiSyncIntervalMin * 60_000));
  }
  for (const timer of timers) timer.unref();
  return timers;
}
