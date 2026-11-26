// Audience targeting, user management and passwords against a real database.
// Run only through `npm test` (scripts/run-tests.js uses TEST_DATABASE_URL, never the shared database).
// This file creates its own rows (names end with RUN) and deletes only those rows at the end.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { signAccessToken } from '../src/lib/jwt.js';
import { logger } from '../src/lib/logger.js';

const app = createApp();
const RUN = `t${Date.now()}`;
const created = { users: [], categories: [], spaces: [], myths: [] };
const mails = [];

let admin, female, male, adminToken, femaleToken, maleToken;
const as = (token) => ({ Authorization: `Bearer ${token}` });

async function makeUser(data) {
  const user = await prisma.user.create({
    data: { email: `${data.alias}-${RUN}@example.com`, passwordHash: await bcrypt.hash('Password123', 4), ...data, alias: `${data.alias}${RUN}` },
  });
  created.users.push(user.id);
  return user;
}

before(async () => {
  // capture emails sent in mock mode
  const warn = logger.warn.bind(logger);
  logger.warn = (obj, msg) => (obj?.subject ? mails.push(obj) : warn(obj, msg));

  admin = await makeUser({ alias: 'adm', role: 'ADMIN' });
  female = await makeUser({ alias: 'fem', ageBand: 'AGE_15_19', gender: 'FEMALE' });
  male = await makeUser({ alias: 'mal', ageBand: 'AGE_15_19', gender: 'MALE' });
  adminToken = signAccessToken(admin);
  femaleToken = signAccessToken(female);
  maleToken = signAccessToken(male);
});

after(async () => {
  await prisma.article.deleteMany({ where: { categoryId: { in: created.categories } } });
  await prisma.category.deleteMany({ where: { id: { in: created.categories } } });
  await prisma.communitySpace.deleteMany({ where: { id: { in: created.spaces } } });
  await prisma.myth.deleteMany({ where: { id: { in: created.myths } } });
  await prisma.adminAction.deleteMany({ where: { adminId: { in: created.users } } });
  await prisma.user.deleteMany({ where: { id: { in: created.users } } });
  await prisma.$disconnect();
});

test('a female-only category and its articles are hidden from males, in lists and by id', async () => {
  const cat = await request(app)
    .post('/api/v1/admin/learning/categories')
    .set(as(adminToken))
    .send({ slug: `periods-${RUN}`, nameEn: 'Periods', nameRw: 'Imihango', genders: ['FEMALE'] });
  assert.equal(cat.status, 201);
  created.categories.push(cat.body.category.id);

  const art = await request(app)
    .post('/api/v1/admin/learning/articles')
    .set(as(adminToken))
    .send({ categoryId: cat.body.category.id, language: 'EN', title: `Periods ${RUN}`, content: 'Text' });
  assert.equal(art.status, 201);

  const femaleList = await request(app).get('/api/v1/learning/articles').set(as(femaleToken));
  const maleList = await request(app).get('/api/v1/learning/articles').set(as(maleToken));
  assert.ok(femaleList.body.articles.some((a) => a.id === art.body.article.id));
  assert.ok(!maleList.body.articles.some((a) => a.id === art.body.article.id));

  const maleCats = await request(app).get('/api/v1/learning/categories').set(as(maleToken));
  assert.ok(!maleCats.body.categories.some((c) => c.id === cat.body.category.id));

  const byId = await request(app).get(`/api/v1/learning/articles/${art.body.article.id}`).set(as(maleToken));
  assert.equal(byId.status, 403);
  assert.equal(byId.body.error.code, 'AGE_RESTRICTED');
});

test('myths for males aged 20+ only', async () => {
  const res = await request(app)
    .post('/api/v1/admin/myths')
    .set(as(adminToken))
    .send({ language: 'EN', mythText: `Myth ${RUN}`, factText: 'Fact', genders: ['MALE'], ageGroups: ['AGE_20_24', 'AGE_25_PLUS'] });
  assert.equal(res.status, 201);
  created.myths.push(res.body.myth.id);

  const see = async (token) => (await request(app).get('/api/v1/myths').set(as(token))).body.myths.some((m) => m.id === res.body.myth.id);
  assert.equal(await see(maleToken), false, 'male 15-19');
  await prisma.user.update({ where: { id: male.id }, data: { ageBand: 'AGE_20_24' } });
  assert.equal(await see(maleToken), true, 'male 20-24');
  assert.equal(await see(femaleToken), false, 'female');
  assert.equal(await see(adminToken), true, 'staff see everything');

  const preview = await request(app).get('/api/v1/admin/audience/preview?ageBand=AGE_25_PLUS&gender=MALE').set(as(adminToken));
  assert.ok(preview.body.myths.some((m) => m.id === res.body.myth.id));
});

test('community spaces by gender', async () => {
  const res = await request(app)
    .post('/api/v1/admin/community/spaces')
    .set(as(adminToken))
    .send({ name: `Girls ${RUN}`, description: 'For girls', genders: ['FEMALE'] });
  assert.equal(res.status, 201);
  created.spaces.push(res.body.space.id);

  const posts = await request(app).get(`/api/v1/community/spaces/${res.body.space.id}/posts`).set(as(maleToken));
  assert.equal(posts.status, 403);
  const ok = await request(app).get(`/api/v1/community/spaces/${res.body.space.id}/posts`).set(as(femaleToken));
  assert.equal(ok.status, 200);
});

test('deleting a category with articles needs force', async () => {
  const id = created.categories[0];
  const refused = await request(app).delete(`/api/v1/admin/learning/categories/${id}`).set(as(adminToken));
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'CATEGORY_NOT_EMPTY');
});

test('admin manages a user: edit, suspend, delete (even after the user reported a post)', async () => {
  const user = await makeUser({ alias: 'rep' });
  const token = signAccessToken(user);

  const edit = await request(app).patch(`/api/v1/admin/users/${user.id}`).set(as(adminToken)).send({ district: 'Huye', gender: 'OTHER' });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.user.gender, 'OTHER');

  await request(app).patch(`/api/v1/admin/users/${user.id}/status`).set(as(adminToken)).send({ suspended: true });
  assert.equal((await request(app).get('/api/v1/auth/me').set(as(token))).body.error.code, 'ACCOUNT_SUSPENDED');
  await request(app).patch(`/api/v1/admin/users/${user.id}/status`).set(as(adminToken)).send({ suspended: false });

  const space = created.spaces[0];
  const post = await prisma.post.create({ data: { spaceId: space, userId: female.id, content: 'hi' } });
  const report = await prisma.report.create({ data: { reporterId: user.id, postId: post.id, reason: 'spam' } });

  const del = await request(app).delete(`/api/v1/admin/users/${user.id}`).set(as(adminToken));
  assert.equal(del.status, 200);
  const kept = await prisma.report.findUnique({ where: { id: report.id } });
  assert.equal(kept.reporterId, null, 'the report is kept without its reporter');

  const log = await request(app).get(`/api/v1/admin/audit-log?targetId=${user.id}`).set(as(adminToken));
  assert.deepEqual(
    log.body.entries.map((e) => e.action).sort(),
    ['user.delete', 'user.suspend', 'user.unsuspend', 'user.update'],
  );
});

test('forgot password → reset → old token refused → login with the new password', async () => {
  const user = await makeUser({ alias: 'pwd' });
  const oldToken = signAccessToken(user);

  await request(app).post('/api/v1/auth/forgot-password').send({ email: user.email });
  // The email is sent in the background after several database calls (slow on a remote database)
  for (let i = 0; i < 200 && !mails.some((m) => m.to === user.email); i++) await new Promise((r) => setTimeout(r, 100));
  const mail = mails.find((m) => m.to === user.email);
  assert.ok(mail, 'reset email sent (mock mode)');
  const token = decodeURIComponent(mail.text.match(/token=(\S+)/)[1]);

  await new Promise((r) => setTimeout(r, 1100)); // tokens carry whole seconds
  const reset = await request(app).post('/api/v1/auth/reset-password').send({ token, newPassword: 'NewPassword9' });
  assert.equal(reset.status, 200);
  assert.equal((await request(app).get('/api/v1/auth/me').set(as(oldToken))).body.error.code, 'SESSION_EXPIRED');
  const login = await request(app).post('/api/v1/auth/login').send({ email: user.email, password: 'NewPassword9' });
  assert.equal(login.status, 200);
});

test('the last admin cannot delete their own account', async () => {
  const others = await prisma.user.count({ where: { role: 'ADMIN', disabledAt: null, NOT: { id: admin.id } } });
  const res = await request(app).delete('/api/v1/admin/me').set(as(adminToken)).send({ password: 'Password123' });
  if (others === 0) assert.equal(res.body.error.code, 'LAST_ADMIN');
  else assert.equal(res.status, 200);
});
