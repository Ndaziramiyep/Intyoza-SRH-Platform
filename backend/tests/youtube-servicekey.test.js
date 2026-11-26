// YouTube link parsing and the AI service key check. No database needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseYoutubeId, readYoutube, verifyYoutube, videoObject, withVideo } from '../src/lib/youtube.js';
import { keysMatch } from '../src/middleware/serviceKey.js';

const ID = 'dQw4w9WgXcQ';

test('accepted YouTube links give the 11-character id', () => {
  for (const url of [
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}`,
    `https://m.youtube.com/watch?v=${ID}`,
    `https://www.youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://www.youtube.com/embed/${ID}`,
    `http://www.youtube.com/watch?v=${ID}`,
    `  https://youtu.be/${ID}  `,
  ]) {
    assert.equal(parseYoutubeId(url), ID, url);
  }
});

test('other links are refused', () => {
  for (const url of [
    'https://vimeo.com/123456',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/watch?v=short',
    `https://www.youtube.com/watch?v=${ID}x`,
    `https://youtube.com.evil.com/watch?v=${ID}`,
    `ftp://youtu.be/${ID}`,
    'not a link',
    `javascript:alert(1)//youtu.be/${ID}`,
    42,
  ]) {
    assert.equal(parseYoutubeId(url), null, String(url));
  }
});

test('readYoutube cleans the link, removes it with null or "", and refuses bad links with 400', () => {
  assert.equal(readYoutube({}), undefined);
  assert.deepEqual(readYoutube({ youtubeUrl: `https://youtu.be/${ID}?t=3` }), {
    youtubeUrl: `https://www.youtube.com/watch?v=${ID}`,
    youtubeId: ID,
  });
  assert.deepEqual(readYoutube({ youtubeUrl: null }), { youtubeUrl: null, youtubeId: null });
  assert.deepEqual(readYoutube({ youtubeUrl: '' }), { youtubeUrl: null, youtubeId: null });
  assert.throws(() => readYoutube({ youtubeUrl: 'https://vimeo.com/1' }), (err) => err.status === 400 && err.code === 'INVALID_YOUTUBE_URL');
});

test('video object for the app (privacy-friendly embed link)', () => {
  assert.deepEqual(videoObject(ID), {
    provider: 'youtube',
    videoId: ID,
    watchUrl: `https://www.youtube.com/watch?v=${ID}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${ID}?rel=0`,
    thumbnailUrl: `https://i.ytimg.com/vi/${ID}/hqdefault.jpg`,
  });
  assert.equal(videoObject(null), undefined);
  assert.equal(withVideo({ id: 1, youtubeId: null }).video, undefined);
  assert.equal(withVideo({ id: 1, youtubeId: ID }).video.videoId, ID);
});

test('optional oEmbed check: unavailable video refused, YouTube unreachable accepted', async () => {
  const answer = (status) => async () => ({ status });
  await verifyYoutube(ID, { enabled: true, fetchImpl: answer(200) });
  await assert.rejects(verifyYoutube(ID, { enabled: true, fetchImpl: answer(404) }), (err) => err.code === 'YOUTUBE_VIDEO_UNAVAILABLE');
  await assert.rejects(verifyYoutube(ID, { enabled: true, fetchImpl: answer(401) }), (err) => err.code === 'YOUTUBE_VIDEO_UNAVAILABLE');
  await verifyYoutube(ID, { enabled: true, fetchImpl: async () => { throw new Error('offline'); } });
  await verifyYoutube(ID, { enabled: false, fetchImpl: answer(404) });
});

test('service key comparison', () => {
  assert.equal(keysMatch('secret-key', 'secret-key'), true);
  assert.equal(keysMatch('secret-kez', 'secret-key'), false);
  assert.equal(keysMatch('secret', 'secret-key'), false);
  assert.equal(keysMatch(undefined, 'secret-key'), false);
  assert.equal(keysMatch('', ''), false);
  assert.equal(keysMatch('x', null), false);
});
