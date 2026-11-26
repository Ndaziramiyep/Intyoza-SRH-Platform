import { config } from '../config.js';
import { httpError } from './httpError.js';

// Optional YouTube videos on courses, lessons and learning articles (patrick01.md section 6).
// One place parses and cleans links, so every route behaves the same.

const ID_RE = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be']);

const invalid = () =>
  httpError(
    400,
    'INVALID_YOUTUBE_URL',
    'youtubeUrl must be a YouTube video link (youtube.com/watch?v=…, youtu.be/…, youtube.com/shorts/… or youtube.com/embed/…)',
  );

/** The 11-character video id of a YouTube link, or null when it is not a YouTube video link. */
export function parseYoutubeId(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (!['https:', 'http:'].includes(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;

  const parts = url.pathname.split('/').filter(Boolean);
  let id = null;
  if (host.endsWith('youtu.be')) id = parts[0];
  else if (parts[0] === 'watch') id = url.searchParams.get('v');
  else if (['shorts', 'embed', 'live'].includes(parts[0])) id = parts[1];
  return id && ID_RE.test(id) ? id : null;
}

export const youtubeWatchUrl = (id) => `https://www.youtube.com/watch?v=${id}`;

/**
 * Reads `youtubeUrl` from an admin's request body.
 * Returns undefined (not sent), { youtubeUrl: null, youtubeId: null } (removed), or the cleaned link and id.
 * Throws 400 INVALID_YOUTUBE_URL for anything that is not a YouTube video link.
 */
export function readYoutube(body = {}) {
  const value = body?.youtubeUrl;
  if (value === undefined) return undefined;
  if (value === null || (typeof value === 'string' && !value.trim())) return { youtubeUrl: null, youtubeId: null };
  const id = parseYoutubeId(value);
  if (!id) throw invalid();
  return { youtubeUrl: youtubeWatchUrl(id), youtubeId: id };
}

/**
 * Optional check that the video exists and can be embedded (YouTube oEmbed, no API key, 5-second timeout).
 * A private or deleted video is refused; if YouTube cannot be reached the link is accepted.
 */
export async function verifyYoutube(id, { enabled = config.youtubeVerify, fetchImpl = fetch } = {}) {
  if (!enabled || !id) return;
  let res;
  try {
    const url = `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeWatchUrl(id))}&format=json`;
    res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) });
  } catch {
    return; // YouTube not reachable: save the link anyway
  }
  if ([400, 401, 403, 404].includes(res.status)) {
    throw httpError(400, 'YOUTUBE_VIDEO_UNAVAILABLE', 'This YouTube video is private, deleted or cannot be embedded');
  }
}

/** readYoutube + verifyYoutube in one step. */
export async function youtubeFields(body = {}) {
  const fields = readYoutube(body);
  if (fields?.youtubeId) await verifyYoutube(fields.youtubeId);
  return fields;
}

/** The object returned to the app so it can play the video. Undefined when there is no video. */
export function videoObject(youtubeId) {
  if (!youtubeId || !ID_RE.test(youtubeId)) return undefined;
  return {
    provider: 'youtube',
    videoId: youtubeId,
    watchUrl: youtubeWatchUrl(youtubeId),
    embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`,
    thumbnailUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
  };
}

/** Adds `video` to an item that has youtubeId (course, lesson, article). Leaves other items unchanged. */
export function withVideo(item) {
  if (!item || typeof item !== 'object') return item;
  const video = videoObject(item.youtubeId);
  return video ? { ...item, video } : item;
}
