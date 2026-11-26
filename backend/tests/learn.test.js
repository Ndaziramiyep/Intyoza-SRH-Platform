// Learning Hub learner API: targeting, published snapshots only, enrol → finish → certificate.
// Run only through `npm test` (TEST_DATABASE_URL). Creates its own rows (RUN) and deletes them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { signAccessToken } from '../src/lib/jwt.js';

const app = createApp();
const RUN = `l${Date.now()}`;
const YT = 'dQw4w9WgXcQ';
const users = [];
const as = (token) => ({ Authorization: `Bearer ${token}` });
let category, girlsCourse, openCourse, draftCourse, lesson1, lesson2, draftLesson, female, male, olderFemale;

async function makeUser(extra) {
  const user = await prisma.user.create({ data: { email: `learner-${users.length}-${RUN}@example.com`, ...extra } });
  users.push(user.id);
  return signAccessToken(user);
}

async function publishedLesson(courseId, order, publishedTitle, draftTitle, extra = {}) {
  const lesson = await prisma.lesson.create({
    data: {
      courseId,
      order,
      type: extra.youtubeId ? 'VIDEO' : 'ARTICLE',
      status: 'DRAFT', // edited after publishing: learners must still get version 1
      publishedVersion: 1,
      translations: { create: [{ language: 'EN', title: draftTitle, body: [{ text: 'draft text' }] }] },
    },
  });
  await prisma.contentVersion.create({
    data: {
      lessonId: lesson.id,
      version: 1,
      snapshot: {
        type: lesson.type,
        minutes: 3,
        mediaUrl: null,
        mediaSize: null,
        youtubeUrl: extra.youtubeId ? `https://www.youtube.com/watch?v=${extra.youtubeId}` : null,
        youtubeId: extra.youtubeId || null,
        translations: [{ language: 'EN', title: publishedTitle, body: [{ text: 'published text' }], transcript: null, subtitlesUrl: null }],
        questions: [],
      },
    },
  });
  return lesson;
}

before(async () => {
  female = await makeUser({ ageBand: 'AGE_15_19', gender: 'FEMALE' });
  male = await makeUser({ ageBand: 'AGE_15_19', gender: 'MALE' });
  olderFemale = await makeUser({ ageBand: 'AGE_20_24', gender: 'FEMALE' });

  category = await prisma.category.create({ data: { slug: `learn-${RUN}`, nameEn: 'Learn', nameRw: 'Kwiga' } });
  const course = (slug, extra) =>
    prisma.course.create({
      data: { categoryId: category.id, slug, ageGroups: [], status: 'PUBLISHED', translations: { create: [{ language: 'EN', title: slug, whatYouLearn: ['a', 'b', 'c'] }] }, ...extra },
    });
  girlsCourse = await course(`girls-${RUN}`, { ageGroups: ['AGE_15_19'], genders: ['FEMALE'], givesCertificate: true, youtubeId: YT, youtubeUrl: `https://www.youtube.com/watch?v=${YT}` });
  openCourse = await course(`open-${RUN}`, {});
  draftCourse = await course(`draft-${RUN}`, { status: 'DRAFT' });

  lesson1 = await publishedLesson(girlsCourse.id, 0, 'Published one', 'Draft one');
  lesson2 = await publishedLesson(girlsCourse.id, 1, 'Published two', 'Draft two', { youtubeId: YT });
  draftLesson = await prisma.lesson.create({ data: { courseId: girlsCourse.id, order: 2, type: 'ARTICLE' } }); // never published
});

after(async () => {
  await prisma.course.deleteMany({ where: { categoryId: category.id } });
  await prisma.category.delete({ where: { id: category.id } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

test('courses follow gender and age; unpublished and hidden courses are 404', async () => {
  const forFemale = await request(app).get('/api/v1/learn/courses').set(as(female));
  assert.equal(forFemale.status, 200);
  const slugs = forFemale.body.courses.map((c) => c.slug);
  assert.ok(slugs.includes(girlsCourse.slug));
  assert.ok(slugs.includes(openCourse.slug));
  assert.ok(!slugs.includes(draftCourse.slug));
  const girls = forFemale.body.courses.find((c) => c.slug === girlsCourse.slug);
  assert.equal(girls.lessonsCount, 2, 'the never-published lesson is not counted');
  assert.equal(girls.video.videoId, YT);
  assert.equal(girls.progress, null);

  const forMale = await request(app).get('/api/v1/learn/courses').set(as(male));
  assert.ok(!forMale.body.courses.some((c) => c.slug === girlsCourse.slug));
  const guest = await request(app).get('/api/v1/learn/courses');
  assert.ok(!guest.body.courses.some((c) => c.slug === girlsCourse.slug));
  assert.ok(guest.body.courses.some((c) => c.slug === openCourse.slug));

  assert.equal((await request(app).get(`/api/v1/learn/courses/${girlsCourse.slug}`).set(as(male))).status, 404);
  assert.equal((await request(app).get(`/api/v1/learn/courses/${girlsCourse.slug}`).set(as(olderFemale))).status, 404);
  assert.equal((await request(app).get(`/api/v1/learn/courses/${draftCourse.slug}`).set(as(female))).status, 404);
  assert.equal((await request(app).get(`/api/v1/learn/lessons/${lesson1.id}`).set(as(male))).status, 404);
});

test('lessons are served from the published snapshot, never the draft', async () => {
  const course = await request(app).get(`/api/v1/learn/courses/${girlsCourse.slug}`).set(as(female));
  assert.equal(course.status, 200);
  assert.deepEqual(course.body.course.lessons.map((l) => l.titles[0].title), ['Published one', 'Published two']);
  assert.equal(course.body.course.lessons[1].video.videoId, YT);

  const lesson = await request(app).get(`/api/v1/learn/lessons/${lesson1.id}`).set(as(female));
  assert.equal(lesson.status, 200);
  assert.equal(lesson.body.lesson.translations[0].title, 'Published one');
  assert.equal(lesson.body.lesson.translations[0].body[0].text, 'published text');
  assert.equal(lesson.body.lesson.nextLessonId, lesson2.id);
  assert.equal((await request(app).get(`/api/v1/learn/lessons/${draftLesson.id}`).set(as(female))).status, 404);
});

test('start → finish every lesson → course completed with a certificate', async () => {
  assert.equal((await request(app).post(`/api/v1/learn/courses/${girlsCourse.slug}/start`)).status, 401);
  const start = await request(app).post(`/api/v1/learn/courses/${girlsCourse.slug}/start`).set(as(female));
  assert.equal(start.status, 200);
  assert.equal(start.body.enrollment.completedAt, null);
  assert.equal((await request(app).post(`/api/v1/learn/courses/${girlsCourse.slug}/start`).set(as(female))).status, 200, 'safe to repeat');
  assert.equal((await request(app).post(`/api/v1/learn/courses/${girlsCourse.slug}/start`).set(as(male))).status, 404);

  const first = await request(app).post(`/api/v1/learn/lessons/${lesson1.id}/done`).set(as(female));
  assert.equal(first.status, 200);
  assert.equal(first.body.course.lessonsDone, 1);
  assert.equal(first.body.certificate, null);

  const second = await request(app).post(`/api/v1/learn/lessons/${lesson2.id}/done`).set(as(female));
  assert.equal(second.body.course.lessonsDone, 2);
  assert.ok(second.body.course.completedAt);
  assert.match(second.body.certificate.code, /^INT-[0-9A-F]{8}-[0-9A-F]{4}$/);

  const again = await request(app).post(`/api/v1/learn/lessons/${lesson2.id}/done`).set(as(female));
  assert.equal(again.body.certificate.code, second.body.certificate.code, 'one certificate per course');

  const certs = await request(app).get('/api/v1/learn/certificates').set(as(female));
  assert.equal(certs.body.certificates.length, 1);
  assert.equal(certs.body.certificates[0].course.slug, girlsCourse.slug);

  const list = await request(app).get('/api/v1/learn/courses').set(as(female));
  const progress = list.body.courses.find((c) => c.slug === girlsCourse.slug).progress;
  assert.equal(progress.lessonsDone, 2);
  assert.ok(progress.completedAt);
});
