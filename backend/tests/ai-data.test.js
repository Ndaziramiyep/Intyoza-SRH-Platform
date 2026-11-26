// AI data management against the test database, with a small local stub in place of the deployed AI service.
// Run only through `npm test` (TEST_DATABASE_URL). Creates its own rows (codes and keys contain RUN) and deletes them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';

const RUN = `T${Date.now()}`;
const KEY = `test-service-key-${RUN}`;
const reloads = [];
// The stub can act like the real host when the AI app is stopped (HTML 404 everywhere), or report an old data version
const stubState = { down: false, dataVersion: 0 };
let stub;

// The stub must exist before the app reads AI_SERVICE_URL
await new Promise((resolve) => {
  stub = http.createServer((req, res) => {
    if (stubState.down) {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      return res.end('<!DOCTYPE html><html><body>Not found</body></html>');
    }
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ chat: true, voice: true, documents: true, dataVersion: stubState.dataVersion }));
    }
    if (req.url === '/admin/reload' && req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        reloads.push({ key: req.headers['x-api-key'], body: JSON.parse(body || '{}') });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404).end();
  });
  stub.listen(0, '127.0.0.1', resolve);
});
process.env.AI_SERVICE_URL = `http://127.0.0.1:${stub.address().port}`;
process.env.AI_SERVICE_KEY = KEY;

const { createApp } = await import('../src/app.js');
const { prisma } = await import('../src/lib/db.js');
const { signAccessToken } = await import('../src/lib/jwt.js');
const { createDocument, deleteDocument, cleanupUnanswered, syncAiService } = await import('../src/services/aiData.service.js');

const app = createApp();
const users = [];
const as = (token) => ({ Authorization: `Bearer ${token}` });
let adminToken, reviewerToken, translatorToken, userToken, versionBefore;

async function makeUser(role) {
  const user = await prisma.user.create({ data: { email: `${role.toLowerCase()}-${RUN}@example.com`, role } });
  users.push(user.id);
  return signAccessToken(user);
}

before(async () => {
  adminToken = await makeUser('ADMIN');
  reviewerToken = await makeUser('HEALTH_REVIEWER');
  translatorToken = await makeUser('TRANSLATOR');
  userToken = await makeUser('USER');
  versionBefore = (await prisma.aiDataVersion.findUnique({ where: { id: 1 } }))?.version ?? 0;
});

after(async () => {
  await prisma.aiUnanswered.deleteMany({ where: { key: { contains: RUN } } });
  await prisma.aiQuestion.deleteMany({ where: { code: { contains: RUN } } });
  await prisma.aiDocument.deleteMany({ where: { title: { contains: RUN } } });
  await prisma.adminAction.deleteMany({ where: { adminId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  // put the data version back as it was
  await prisma.aiDataVersion.upsert({ where: { id: 1 }, create: { id: 1, version: versionBefore }, update: { version: versionBefore } });
  await prisma.$disconnect();
  stub.close();
});

const question = (n, extra = {}) => ({
  code: `Q${n}${RUN}`,
  topic: 'Contraception',
  questionEn: `What is method ${n}?`,
  answerEn: `Method ${n} is…`,
  sources: ['Ministry of Health'],
  ...extra,
});

test('roles: a health reviewer manages questions but cannot delete or publish; other roles are refused', async () => {
  const created = await request(app).post('/api/v1/admin/ai/questions').set(as(reviewerToken)).send(question(1));
  assert.equal(created.status, 201);
  assert.equal(created.body.question.status, 'DRAFT');
  const id = created.body.question.id;

  const edited = await request(app).patch(`/api/v1/admin/ai/questions/${id}`).set(as(reviewerToken)).send({ answerRw: 'Igisubizo' });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.question.answerRw, 'Igisubizo');

  const phrasing = await request(app).post(`/api/v1/admin/ai/questions/${id}/phrasings`).set(as(reviewerToken)).send({ text: 'method 1?', language: 'EN', split: 'TEST' });
  assert.equal(phrasing.status, 201);

  const list = await request(app).get(`/api/v1/admin/ai/questions?q=Q1${RUN}`).set(as(reviewerToken));
  assert.equal(list.status, 200);
  assert.equal(list.body.questions.length, 1);
  assert.equal(list.body.questions[0].phrasingsCount, 1);

  assert.equal((await request(app).delete(`/api/v1/admin/ai/questions/${id}`).set(as(reviewerToken))).status, 403);
  assert.equal((await request(app).post('/api/v1/admin/ai/publish').set(as(reviewerToken))).status, 403);
  assert.equal((await request(app).post('/api/v1/admin/ai/documents').set(as(reviewerToken))).status, 403);
  assert.equal((await request(app).get('/api/v1/admin/ai/questions').set(as(translatorToken))).status, 403);
  assert.equal((await request(app).get('/api/v1/admin/ai/questions').set(as(userToken))).status, 403);
  assert.equal((await request(app).get('/api/v1/admin/ai/questions')).status, 401);
  // the staff router does not open the admin-only routes to reviewers
  assert.equal((await request(app).get('/api/v1/admin/users').set(as(reviewerToken))).status, 403);

  const dup = await request(app).post('/api/v1/admin/ai/questions').set(as(adminToken)).send(question(1));
  assert.equal(dup.status, 409);
  const bad = await request(app).post('/api/v1/admin/ai/questions').set(as(adminToken)).send({ code: 'X' });
  assert.equal(bad.status, 400);
});

test('the AI service routes need the service key', async () => {
  assert.equal((await request(app).get('/api/v1/ai-data/export')).status, 401);
  assert.equal((await request(app).get('/api/v1/ai-data/export').set('X-API-Key', 'wrong')).status, 401);
  assert.equal((await request(app).get('/api/v1/ai-data/export').set(as(adminToken))).status, 401);
  assert.equal((await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY)).status, 200);
});

test('publish: version + 1, drafts become published, reload is called; export has published data only', async () => {
  const draft = await request(app).post('/api/v1/admin/ai/questions').set(as(adminToken)).send(question(2));
  const before = await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY);
  assert.ok(!before.body.questions.some((q) => q.code === `Q2${RUN}`), 'a draft is not exported');

  const published = await request(app).post('/api/v1/admin/ai/publish').set(as(adminToken));
  assert.equal(published.status, 200);
  assert.equal(published.body.version, before.body.version + 1);
  assert.ok(published.body.published >= 2);
  assert.equal(published.body.reload.ok, true);
  assert.equal(reloads.at(-1).key, KEY);
  assert.equal(reloads.at(-1).body.version, published.body.version);

  const after = await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY);
  assert.equal(after.body.version, published.body.version);
  const q1 = after.body.questions.find((q) => q.code === `Q1${RUN}`);
  assert.equal(q1.answerRw, 'Igisubizo');
  assert.deepEqual(q1.phrasings, [{ text: 'method 1?', language: 'EN', split: 'TEST' }]);

  // Editing a published question: back to DRAFT, the export keeps the published text until the next Publish
  const id = draft.body.question.id;
  const edit = await request(app).patch(`/api/v1/admin/ai/questions/${id}`).set(as(reviewerToken)).send({ answerEn: 'Changed answer' });
  assert.equal(edit.body.question.status, 'DRAFT');
  assert.equal(edit.body.question.hasUnpublishedChanges, true);
  const kept = await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY);
  assert.equal(kept.body.questions.find((q) => q.code === `Q2${RUN}`).answerEn, 'Method 2 is…');

  await request(app).post('/api/v1/admin/ai/publish').set(as(adminToken));
  const live = await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY);
  assert.equal(live.body.questions.find((q) => q.code === `Q2${RUN}`).answerEn, 'Changed answer');

  const status = await request(app).get('/api/v1/admin/ai/status').set(as(reviewerToken));
  assert.equal(status.status, 200);
  assert.equal(status.body.ai.reachable, true);
  assert.equal(status.body.backend.version, live.body.version);
});

test('publish is saved even when the AI service cannot be reached', async () => {
  const { publish } = await import('../src/services/aiData.service.js');
  const result = await publish(null, { reloadImpl: async () => ({ ok: false, reason: 'ECONNREFUSED' }) });
  assert.equal(result.reload.ok, false);
  const row = await prisma.aiDataVersion.findUnique({ where: { id: 1 } });
  assert.equal(row.version, result.version);
});

test('unanswered questions: batch upsert, repeated key adds to timesAsked, review rules', async () => {
  const send = (items) => request(app).post('/api/v1/ai-data/unanswered').set('X-API-Key', KEY).send({ items });
  const first = await send([
    { key: `how long ${RUN}`, text: 'How long does it last?', language: 'EN', date: '2026-11-20' },
    { key: `how long ${RUN}`, text: 'How long does it last?', language: 'EN', date: '2026-11-21' },
    { key: `igihe ${RUN}`, text: 'Bimara igihe kingana iki?', language: 'RW', date: '2026-11-21' },
  ]);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { received: 3, created: 2, updated: 0 });

  const second = await send([{ key: `how long ${RUN}`, text: 'How long does it last?', language: 'EN', date: '2026-11-23' }]);
  assert.deepEqual(second.body, { received: 1, created: 0, updated: 1 });

  const row = await prisma.aiUnanswered.findUnique({ where: { key: `how long ${RUN}` } });
  assert.equal(row.timesAsked, 3);
  assert.equal(row.firstAsked.toISOString(), '2026-11-20T00:00:00.000Z');
  assert.equal(row.lastAsked.toISOString(), '2026-11-23T00:00:00.000Z');

  assert.equal((await send([{ key: 'k', text: 't', language: 'EN', date: '2026-11-23T10:00:00Z' }])).status, 400, 'no time of day');
  assert.equal((await send([{ key: 'k', text: 't', language: 'FR', date: '2026-11-23' }])).status, 400);
  assert.equal((await send(Array.from({ length: 501 }, (_, i) => ({ key: `k${i}`, text: 't', language: 'EN', date: '2026-11-23' })))).status, 413);

  const list = await request(app).get('/api/v1/admin/ai/unanswered').set(as(reviewerToken));
  assert.equal(list.status, 200);
  const mine = list.body.items.filter((i) => i.key.includes(RUN));
  assert.equal(mine[0].key, `how long ${RUN}`, 'most asked first');
  assert.ok(!('userId' in mine[0]) && !('sessionId' in mine[0]));

  const q = await prisma.aiQuestion.findFirst({ where: { code: `Q1${RUN}` } });
  const needsLink = await request(app).patch(`/api/v1/admin/ai/unanswered/${row.id}`).set(as(reviewerToken)).send({ status: 'ADDED_AS_PHRASING' });
  assert.equal(needsLink.status, 400);
  const reviewed = await request(app)
    .patch(`/api/v1/admin/ai/unanswered/${row.id}`)
    .set(as(reviewerToken))
    .send({ status: 'ADDED_AS_PHRASING', linkedQuestionId: q.id, reviewerNotes: 'Same as Q1' });
  assert.equal(reviewed.status, 200);
  assert.equal(reviewed.body.item.status, 'ADDED_AS_PHRASING');
  assert.ok(reviewed.body.item.reviewedById);
});

test('daily cleanup deletes rows not asked for 90 days', async () => {
  await prisma.aiUnanswered.create({
    data: { key: `old ${RUN}`, text: 'old', language: 'EN', firstAsked: new Date('2025-01-01'), lastAsked: new Date('2025-01-01') },
  });
  const deleted = await cleanupUnanswered(90);
  assert.ok(deleted >= 1);
  assert.equal(await prisma.aiUnanswered.count({ where: { key: `old ${RUN}` } }), 0);
  assert.equal(await prisma.aiUnanswered.count({ where: { key: `igihe ${RUN}` } }), 1);
});

test('documents: wrong file type refused; upload saves the row, status set by the AI service, delete removes the file', async () => {
  const wrong = await request(app)
    .post('/api/v1/admin/ai/documents')
    .set(as(adminToken))
    .field('title', `Doc ${RUN}`)
    .field('source', 'WHO')
    .field('language', 'EN')
    .attach('file', Buffer.from('<html></html>'), { filename: 'x.html', contentType: 'text/html' });
  assert.equal(wrong.status, 400);

  const removed = [];
  const doc = await createDocument(
    { title: `Doc ${RUN}`, source: 'WHO', language: 'EN' },
    { path: 'unused', size: 1234 },
    null,
    { upload: async () => ({ url: 'https://res.cloudinary.com/demo/raw/upload/doc.pdf', publicId: 'doc-1' }) },
  );
  assert.equal(doc.status, 'UPLOADED');
  assert.equal(doc.sizeBytes, 1234);

  const exported = await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY);
  assert.ok(exported.body.documents.some((d) => d.id === doc.id));

  const indexed = await request(app).patch(`/api/v1/ai-data/documents/${doc.id}`).set('X-API-Key', KEY).send({ status: 'INDEXED' });
  assert.equal(indexed.status, 200);
  assert.equal(indexed.body.document.status, 'INDEXED');
  assert.equal((await request(app).patch(`/api/v1/ai-data/documents/${doc.id}`).set('X-API-Key', KEY).send({ status: 'UPLOADED' })).status, 400);

  const list = await request(app).get('/api/v1/admin/ai/documents').set(as(reviewerToken));
  assert.ok(list.body.documents.some((d) => d.id === doc.id && !('filePublicId' in d)));

  await deleteDocument(doc.id, { remove: async (publicId, kind) => removed.push([publicId, kind]) });
  assert.deepEqual(removed, [['doc-1', 'raw']]);
});

test('AI service down: chat-free routes keep working, publish is saved, status says unreachable', async () => {
  stubState.down = true;
  try {
    const status = await request(app).get('/api/v1/admin/ai/status').set(as(adminToken));
    assert.equal(status.status, 200);
    assert.equal(status.body.ai.reachable, false);
    assert.equal(status.body.ai.reason, 'HTTP 404');
    assert.equal(status.body.inSync, null);

    const before = reloads.length;
    const published = await request(app).post('/api/v1/admin/ai/publish').set(as(adminToken));
    assert.equal(published.status, 200, 'publish is saved even though the AI service is down');
    assert.equal(published.body.reload.ok, false);
    assert.equal(reloads.length, before);

    const manual = await request(app).post('/api/v1/admin/ai/reload').set(as(adminToken));
    assert.equal(manual.status, 200);
    assert.equal(manual.body.reload.ok, false);

    const sync = await syncAiService();
    assert.equal(sync.action, 'none');
    assert.match(sync.reason, /unreachable/);

    // the export the AI service downloads on start still works
    const exported = await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY);
    assert.equal(exported.status, 200);
    assert.equal(exported.body.version, published.body.version);
  } finally {
    stubState.down = false;
  }
});

test('AI service back with old data: the sync check asks it to reload; in sync = nothing to do', async () => {
  const { version } = (await request(app).get('/api/v1/ai-data/export').set('X-API-Key', KEY)).body;
  stubState.dataVersion = version - 1; // it missed the last publish
  const before = reloads.length;
  const sync = await syncAiService();
  assert.equal(sync.action, 'reload');
  assert.equal(sync.from, version - 1);
  assert.equal(sync.to, version);
  assert.equal(sync.reload.ok, true);
  assert.equal(reloads.length, before + 1);
  assert.equal(reloads.at(-1).body.version, version);

  const status = await request(app).get('/api/v1/admin/ai/status').set(as(reviewerToken));
  assert.equal(status.body.loadedVersion, version - 1);
  assert.equal(status.body.inSync, false);
  assert.equal(status.body.lastSync.action, 'reload');

  stubState.dataVersion = version; // reloaded
  assert.equal((await syncAiService()).action, 'none');
  assert.equal(reloads.length, before + 1, 'no reload when in sync');
  const synced = await request(app).get('/api/v1/admin/ai/status').set(as(adminToken));
  assert.equal(synced.body.inSync, true);

  // an AI service that does not report dataVersion is never reloaded over and over
  const noVersion = await syncAiService({ healthImpl: async () => ({ reachable: true, health: { chat: true } }) });
  assert.equal(noVersion.action, 'none');

  // only admins can press Reload now
  assert.equal((await request(app).post('/api/v1/admin/ai/reload').set(as(reviewerToken))).status, 403);
  const manual = await request(app).post('/api/v1/admin/ai/reload').set(as(adminToken));
  assert.equal(manual.body.reload.ok, true);
  assert.equal(manual.body.version, version);
});
