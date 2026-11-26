// Learning Hub review, publishing, versions, translation queue and reports.
// Run only through `npm test` (TEST_DATABASE_URL). Creates its own rows (RUN) and deletes them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { signAccessToken } from '../src/lib/jwt.js';

const app = createApp();
const RUN = `r${Date.now()}`;
const users = [];
const categories = [];
const as = (token) => ({ Authorization: `Bearer ${token}` });
let admin, reviewer, translator;
const state = {};

async function makeUser(role, extra = {}) {
  const user = await prisma.user.create({ data: { email: `${role.toLowerCase()}-${users.length}-${RUN}@example.com`, role, ...extra } });
  users.push(user.id);
  return user;
}

before(async () => {
  admin = signAccessToken(await makeUser('ADMIN'));
  reviewer = signAccessToken(await makeUser('HEALTH_REVIEWER'));
  translator = signAccessToken(await makeUser('TRANSLATOR'));

  const cat = await request(app).post('/api/v1/admin/categories').set(as(admin)).send({ names: { EN: `Puberty ${RUN}`, RW: 'Ubwangavu' } });
  categories.push(cat.body.category.id);
  const course = await request(app)
    .post('/api/v1/admin/courses')
    .set(as(admin))
    .send({
      categoryId: cat.body.category.id,
      translations: { EN: { title: `Body changes ${RUN}`, whatYouLearn: ['a', 'b', 'c'] }, RW: { title: 'Impinduka', whatYouLearn: ['a', 'b', 'c'] } },
      givesCertificate: true,
    });
  state.courseId = course.body.course.id;
  const lesson = await request(app).post(`/api/v1/admin/courses/${state.courseId}/lessons`).set(as(admin)).send({ type: 'ARTICLE' });
  state.lessonId = lesson.body.lesson.id;
  await request(app).put(`/api/v1/admin/lessons/${state.lessonId}`).set(as(admin)).send({ title: 'Version one', body: [{ text: 'First text' }] });
});

after(async () => {
  await prisma.course.deleteMany({ where: { categoryId: { in: categories } } });
  await prisma.category.deleteMany({ where: { id: { in: categories } } });
  await prisma.adminAction.deleteMany({ where: { adminId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

const lessonUrl = (path = '') => `/api/v1/admin/lessons/${state.lessonId}${path}`;

test('translation queue lists lessons missing RW or FR; translators and admins only', async () => {
  const res = await request(app).get('/api/v1/admin/translations').set(as(translator));
  assert.equal(res.status, 200);
  const mine = res.body.lessons.find((l) => l.id === state.lessonId);
  assert.deepEqual(mine.needs, { RW: 'MISSING', FR: 'MISSING' });
  assert.equal((await request(app).get('/api/v1/admin/translations').set(as(reviewer))).status, 403);
});

test('DRAFT → IN_REVIEW → CHANGES_REQUESTED → IN_REVIEW → APPROVED → PUBLISHED, with the course published too', async () => {
  const notReady = await request(app).post(lessonUrl('/submit')).set(as(admin));
  assert.equal(notReady.status, 422);
  assert.ok(notReady.body.error.details.some((d) => d.includes('RW')));

  await request(app).put(lessonUrl('/translations/RW')).set(as(translator)).send({ title: 'Verisiyo ya mbere', body: [{ text: 'Inyandiko' }] });
  const submitted = await request(app).post(lessonUrl('/submit')).set(as(admin));
  assert.equal(submitted.status, 200);
  assert.equal(submitted.body.lesson.status, 'IN_REVIEW');

  const queue = await request(app).get('/api/v1/admin/reviews').set(as(reviewer));
  const item = queue.body.lessons.find((l) => l.id === state.lessonId);
  assert.equal(item.isEdit, false);

  assert.equal((await request(app).post(lessonUrl('/review')).set(as(admin)).send({ decision: 'APPROVED' })).status, 403, 'only health reviewers review');
  assert.equal((await request(app).post(lessonUrl('/review')).set(as(reviewer)).send({ decision: 'CHANGES_REQUESTED' })).status, 400, 'comment needed');
  const sentBack = await request(app).post(lessonUrl('/review')).set(as(reviewer)).send({ decision: 'CHANGES_REQUESTED', comment: 'Add a source' });
  assert.equal(sentBack.body.lesson.status, 'CHANGES_REQUESTED');
  assert.equal(sentBack.body.lesson.lastReview.comment, 'Add a source');
  assert.equal((await request(app).post(lessonUrl('/publish')).set(as(admin))).status, 409);
  assert.equal((await request(app).post(lessonUrl('/submit')).set(as(reviewer))).status, 403, 'only admins submit');

  await request(app).post(lessonUrl('/submit')).set(as(admin));
  const approved = await request(app).post(lessonUrl('/review')).set(as(reviewer)).send({ decision: 'APPROVED', comment: 'Good' });
  assert.equal(approved.body.lesson.status, 'APPROVED');
  assert.equal((await request(app).post(lessonUrl('/publish')).set(as(reviewer))).status, 403);
  const published = await request(app).post(lessonUrl('/publish')).set(as(admin));
  assert.equal(published.status, 200);
  assert.equal(published.body.version, 1);
  assert.equal(published.body.lesson.status, 'PUBLISHED');
  assert.equal(published.body.lesson.publishedVersion, 1);
  assert.equal(published.body.coursePublished, true);
  const course = await prisma.course.findUnique({ where: { id: state.courseId } });
  assert.equal(course.status, 'PUBLISHED');
});

test('an edit after publishing goes back to DRAFT and keeps the published version; versions and restore', async () => {
  const edited = await request(app).put(lessonUrl()).set(as(admin)).send({ title: 'Version two' });
  assert.equal(edited.body.lesson.status, 'DRAFT');
  assert.equal(edited.body.lesson.publishedVersion, 1);

  await request(app).post(lessonUrl('/submit')).set(as(admin));
  const queue = await request(app).get('/api/v1/admin/reviews').set(as(admin));
  assert.equal(queue.body.lessons.find((l) => l.id === state.lessonId).isEdit, true);
  await request(app).post(lessonUrl('/review')).set(as(reviewer)).send({ decision: 'APPROVED' });
  const second = await request(app).post(lessonUrl('/publish')).set(as(admin));
  assert.equal(second.body.version, 2);

  const versions = await request(app).get(lessonUrl('/versions')).set(as(admin));
  assert.deepEqual(versions.body.versions.map((v) => [v.version, v.live]), [[2, true], [1, false]]);
  assert.ok(versions.body.versions[0].editedBy.id);

  const restored = await request(app).post(lessonUrl('/versions/1/restore')).set(as(admin));
  assert.equal(restored.status, 200);
  assert.equal(restored.body.lesson.status, 'DRAFT');
  assert.equal(restored.body.lesson.publishedVersion, 2, 'learners keep version 2 until the restore is reviewed and published');
  assert.equal(restored.body.lesson.translations.find((t) => t.language === 'EN').title, 'Version one');
  assert.equal((await request(app).post(lessonUrl('/versions/9/restore')).set(as(admin))).status, 404);
});

test('reports: totals, where learners stop, filters and the "<5" rule; .xlsx export', async () => {
  // 6 female learners aged 15-19 in Gasabo started; 2 finished with a certificate
  for (let i = 0; i < 6; i += 1) {
    const u = await makeUser('USER', { ageBand: 'AGE_15_19', gender: 'FEMALE', district: 'Gasabo' });
    await prisma.enrollment.create({ data: { userId: u.id, courseId: state.courseId, completedAt: i < 2 ? new Date() : null } });
    if (i < 2) {
      await prisma.lessonProgress.create({ data: { userId: u.id, lessonId: state.lessonId, doneAt: new Date() } });
      await prisma.certificate.create({ data: { userId: u.id, courseId: state.courseId, code: `C-${RUN}-${i}` } });
    }
  }
  // staff are never counted
  const staff = await prisma.user.findFirst({ where: { id: users[0] } });
  await prisma.enrollment.create({ data: { userId: staff.id, courseId: state.courseId } });

  const res = await request(app).get(`/api/v1/admin/reports?course=${state.courseId}`).set(as(admin));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.totals, { reach: 6, completions: '<5', certificates: '<5', completionRate: 33.3 });
  const row = res.body.courses[0];
  assert.equal(row.reach, 6);
  assert.deepEqual(row.dropOff.map((d) => [d.lessonsFinished, d.learners, d.stoppedBefore.position]), [[0, '<5', 1]]);

  const filtered = await request(app).get(`/api/v1/admin/reports?course=${state.courseId}&ageGroup=AGE_15_19&gender=FEMALE&district=gasabo&from=2020-01-01`).set(as(admin));
  assert.equal(filtered.body.totals.reach, 6);
  const males = await request(app).get(`/api/v1/admin/reports?course=${state.courseId}&gender=MALE`).set(as(admin));
  assert.equal(males.body.totals.reach, 0);
  assert.equal(males.body.totals.completionRate, null);
  assert.equal((await request(app).get('/api/v1/admin/reports?from=yesterday').set(as(admin))).status, 400);
  assert.equal((await request(app).get('/api/v1/admin/reports').set(as(reviewer))).status, 403);

  const file = await request(app)
    .get(`/api/v1/admin/reports/export?course=${state.courseId}`)
    .set(as(admin))
    .buffer(true)
    .parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
  assert.equal(file.status, 200);
  assert.match(file.headers['content-type'], /spreadsheetml/);
  assert.equal(file.body.subarray(0, 2).toString(), 'PK', 'an .xlsx file is a zip');
});
