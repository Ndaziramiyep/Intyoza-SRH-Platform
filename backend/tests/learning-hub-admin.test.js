// Learning Hub admin content: categories, courses, lessons, translations, media, YouTube links.
// Run only through `npm test` (TEST_DATABASE_URL). Creates its own rows (slugs contain RUN) and deletes them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { signAccessToken } from '../src/lib/jwt.js';
import { createMediaAsset } from '../src/services/courses.service.js';

const app = createApp();
const RUN = `t${Date.now()}`;
const YT = 'dQw4w9WgXcQ';
const users = [];
const categories = [];
const media = [];
const as = (token) => ({ Authorization: `Bearer ${token}` });
let admin, reviewer, translator, learner;

async function makeUser(role) {
  const user = await prisma.user.create({ data: { email: `${role.toLowerCase()}-hub-${RUN}@example.com`, role } });
  users.push(user.id);
  return signAccessToken(user);
}

before(async () => {
  admin = await makeUser('ADMIN');
  reviewer = await makeUser('HEALTH_REVIEWER');
  translator = await makeUser('TRANSLATOR');
  learner = await makeUser('USER');
});

after(async () => {
  await prisma.course.deleteMany({ where: { categoryId: { in: categories } } });
  await prisma.article.deleteMany({ where: { categoryId: { in: categories } } });
  await prisma.category.deleteMany({ where: { id: { in: categories } } });
  await prisma.mediaAsset.deleteMany({ where: { id: { in: media } } });
  await prisma.adminAction.deleteMany({ where: { adminId: { in: users } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

const state = {};

test('categories: create with names per language, edit, reorder, delete refused while used', async () => {
  const a = await request(app)
    .post('/api/v1/admin/categories')
    .set(as(admin))
    .send({ names: { EN: `Family planning ${RUN}`, RW: 'Kuboneza urubyaro', FR: 'Planification familiale' }, descriptions: { EN: 'Methods' }, ageGroups: ['AGE_15_19'] });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(a.body.category.slug, `family-planning-${RUN}`);
  assert.equal(a.body.category.translations.length, 3);
  categories.push(a.body.category.id);

  const b = await request(app).post('/api/v1/admin/categories').set(as(admin)).send({ slug: `periods-${RUN}`, names: { EN: 'Periods', RW: 'Imihango' } });
  assert.equal(b.status, 201);
  categories.push(b.body.category.id);

  assert.equal((await request(app).post('/api/v1/admin/categories').set(as(admin)).send({ names: { EN: 'Only English' } })).status, 400);

  const edit = await request(app).put(`/api/v1/admin/categories/${b.body.category.id}`).set(as(admin)).send({ names: { RW: 'Imihango y’abakobwa' }, visible: false });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.category.nameRw, 'Imihango y’abakobwa');
  assert.equal(edit.body.category.visible, false);

  const order = await request(app).put('/api/v1/admin/categories/order').set(as(admin)).send({ ids: [b.body.category.id, a.body.category.id] });
  assert.equal(order.status, 200);
  const orders = Object.fromEntries(order.body.categories.filter((c) => categories.includes(c.id)).map((c) => [c.id, c.order]));
  assert.equal(orders[b.body.category.id], 0);
  assert.equal(orders[a.body.category.id], 1);
  assert.equal((await request(app).put('/api/v1/admin/categories/order').set(as(admin)).send({ ids: ['00000000-0000-4000-8000-000000000000'] })).status, 400);

  // only admins
  assert.equal((await request(app).get('/api/v1/admin/categories').set(as(reviewer))).status, 403);
  state.categoryId = a.body.category.id;
  state.emptyCategoryId = b.body.category.id;
});

test('courses: create with translations and a YouTube intro, slug from the English title, video in the answer', async () => {
  const bad = await request(app)
    .post('/api/v1/admin/courses')
    .set(as(admin))
    .send({ categoryId: state.categoryId, translations: { EN: { title: 'X' } }, youtubeUrl: 'https://vimeo.com/123' });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'INVALID_YOUTUBE_URL');

  const res = await request(app)
    .post('/api/v1/admin/courses')
    .set(as(admin))
    .send({
      categoryId: state.categoryId,
      translations: {
        EN: { title: `Contraception basics ${RUN}`, description: 'Short course', whatYouLearn: ['a', 'b', 'c'] },
        RW: { title: 'Ibyibanze', whatYouLearn: ['a', 'b', 'c'] },
      },
      youtubeUrl: `https://youtu.be/${YT}?t=5`,
      ageGroups: ['AGE_15_19', 'AGE_20_24'],
      givesCertificate: true,
    });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const course = res.body.course;
  assert.equal(course.slug, `contraception-basics-${RUN.toLowerCase()}`);
  assert.equal(course.youtubeUrl, `https://www.youtube.com/watch?v=${YT}`);
  assert.equal(course.video.embedUrl, `https://www.youtube-nocookie.com/embed/${YT}?rel=0`);
  assert.equal(course.translations.length, 2);
  state.courseId = course.id;
  state.courseSlug = course.slug;

  const put = await request(app).put(`/api/v1/admin/courses/${course.id}`).set(as(admin)).send({ youtubeUrl: null, order: 3 });
  assert.equal(put.status, 200);
  assert.equal(put.body.course.video, undefined);
  assert.equal(put.body.course.order, 3);
  // PR 3 alias still works
  const patch = await request(app).patch(`/api/v1/admin/courses/${course.id}`).set(as(admin)).send({ youtubeUrl: `https://www.youtube.com/watch?v=${YT}` });
  assert.equal(patch.body.course.video.videoId, YT);

  // staff can read, only admins write
  const list = await request(app).get(`/api/v1/admin/courses?category=${state.categoryId}`).set(as(translator));
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.courses.find((c) => c.id === course.id).languages.sort(), ['EN', 'RW']);
  assert.equal((await request(app).get(`/api/v1/admin/courses/${course.id}`).set(as(reviewer))).status, 200);
  assert.equal((await request(app).put(`/api/v1/admin/courses/${course.id}`).set(as(reviewer)).send({ order: 1 })).status, 403);
  assert.equal((await request(app).get('/api/v1/admin/courses').set(as(learner))).status, 403);

  const del = await request(app).delete(`/api/v1/admin/categories/${state.categoryId}`).set(as(admin));
  assert.equal(del.status, 409);
});

test('lessons: add, reorder, save text, quiz and a YouTube video; file and YouTube together refused', async () => {
  const ids = [];
  for (const type of ['ARTICLE', 'VIDEO', 'QUIZ']) {
    const res = await request(app).post(`/api/v1/admin/courses/${state.courseId}/lessons`).set(as(admin)).send({ type });
    assert.equal(res.status, 201);
    ids.push(res.body.lesson.id);
  }
  const [articleId, videoId, quizId] = ids;
  assert.equal((await request(app).put(`/api/v1/admin/courses/${state.courseId}/lessons/order`).set(as(admin)).send({ ids: [ids[0], ids[1]] })).status, 400);
  const order = await request(app).put(`/api/v1/admin/courses/${state.courseId}/lessons/order`).set(as(admin)).send({ ids: [quizId, articleId, videoId] });
  assert.equal(order.status, 200);
  assert.deepEqual(order.body.course.lessons.map((l) => l.id), [quizId, articleId, videoId]);

  const article = await request(app)
    .put(`/api/v1/admin/lessons/${articleId}`)
    .set(as(admin))
    .send({ title: 'What is contraception?', body: [{ text: 'Screen 1' }, { text: 'Screen 2' }], minutes: 4 });
  assert.equal(article.status, 200, JSON.stringify(article.body));
  assert.equal(article.body.lesson.translations[0].title, 'What is contraception?');

  assert.equal((await request(app).put(`/api/v1/admin/lessons/${articleId}`).set(as(admin)).send({ youtubeUrl: `https://youtu.be/${YT}` })).status, 400, 'only VIDEO lessons');

  const asset = await createMediaAsset({ path: 'unused', size: 2048, kind: 'VIDEO' }, null, {
    upload: async () => ({ url: 'https://res.cloudinary.com/demo/video/upload/v.mp4', publicId: 'v-1' }),
  });
  media.push(asset.id);
  const both = await request(app).put(`/api/v1/admin/lessons/${videoId}`).set(as(admin)).send({ mediaId: asset.id, youtubeUrl: `https://youtu.be/${YT}` });
  assert.equal(both.status, 400);
  assert.equal(both.body.error.code, 'MEDIA_CONFLICT');

  const file = await request(app).put(`/api/v1/admin/lessons/${videoId}`).set(as(admin)).send({ mediaId: asset.id });
  assert.equal(file.body.lesson.mediaUrl, asset.url);
  assert.equal(file.body.lesson.mediaSize, 2048);
  const video = await request(app)
    .put(`/api/v1/admin/lessons/${videoId}`)
    .set(as(admin))
    .send({ youtubeUrl: `https://www.youtube.com/shorts/${YT}`, title: 'A short video', transcript: 'What is said in the video' });
  assert.equal(video.status, 200);
  assert.equal(video.body.lesson.mediaUrl, null, 'the YouTube link replaces the file');
  assert.equal(video.body.lesson.video.videoId, YT);

  const badQuiz = await request(app).put(`/api/v1/admin/lessons/${quizId}`).set(as(admin)).send({ questions: [{ question: 'Q', options: ['a'], correctIndex: 0 }] });
  assert.equal(badQuiz.status, 400);
  const quiz = await request(app)
    .put(`/api/v1/admin/lessons/${quizId}`)
    .set(as(admin))
    .send({ title: 'Check yourself', questions: [{ question: 'Is the pill 99% effective when used right?', options: ['Yes', 'No'], correctIndex: 0 }] });
  assert.equal(quiz.status, 200);
  assert.equal(quiz.body.lesson.quizQuestions.length, 1);
  assert.equal((await request(app).put(`/api/v1/admin/lessons/${quizId}`).set(as(admin)).send({ status: 'PUBLISHED' })).status, 400, 'no publishing without review');

  state.lessons = { articleId, videoId, quizId };
});

test('translations: a translator writes RW and FR but not English; an admin can', async () => {
  const { articleId } = state.lessons;
  const en = await request(app).put(`/api/v1/admin/lessons/${articleId}/translations/EN`).set(as(translator)).send({ title: 'x' });
  assert.equal(en.status, 403);
  const rw = await request(app)
    .put(`/api/v1/admin/lessons/${articleId}/translations/RW`)
    .set(as(translator))
    .send({ title: 'Kuboneza urubyaro ni iki?', body: [{ text: 'Ipaji 1' }] });
  assert.equal(rw.status, 200);
  assert.ok(rw.body.lesson.translations.some((t) => t.language === 'RW'));
  assert.equal((await request(app).put(`/api/v1/admin/lessons/${articleId}/translations/RW`).set(as(reviewer)).send({ title: 'x' })).status, 403);
  assert.equal((await request(app).get(`/api/v1/admin/lessons/${articleId}`).set(as(translator))).status, 200);
});

test('articles accept a YouTube link, which turns off low-data and is returned as a video', async () => {
  const res = await request(app)
    .post('/api/v1/admin/learning/articles')
    .set(as(admin))
    .send({ categoryId: state.emptyCategoryId, language: 'EN', title: `Video article ${RUN}`, content: 'Text', isLowData: true, youtubeUrl: `https://m.youtube.com/watch?v=${YT}` });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.article.isLowData, false);
  assert.equal(res.body.article.video.videoId, YT);
  const bad = await request(app).patch(`/api/v1/admin/learning/articles/${res.body.article.id}`).set(as(admin)).send({ youtubeUrl: 'https://youtube.com/playlist?list=PL1' });
  assert.equal(bad.status, 400);
  const off = await request(app).patch(`/api/v1/admin/learning/articles/${res.body.article.id}`).set(as(admin)).send({ youtubeUrl: '' });
  assert.equal(off.body.article.video, undefined);
});

test('media upload refuses other file types; lesson delete is refused while learners have progress', async () => {
  const wrong = await request(app).post('/api/v1/admin/media').set(as(admin)).attach('file', Buffer.from('%PDF'), { filename: 'a.pdf', contentType: 'application/pdf' });
  assert.equal(wrong.status, 400);

  const { quizId } = state.lessons;
  const learnerId = users[3];
  await prisma.lessonProgress.create({ data: { userId: learnerId, lessonId: quizId, doneAt: new Date() } });
  const refused = await request(app).delete(`/api/v1/admin/lessons/${quizId}`).set(as(admin));
  assert.equal(refused.status, 409);
  assert.equal(refused.body.error.code, 'HAS_LEARNERS');
  assert.equal((await request(app).delete(`/api/v1/admin/lessons/${quizId}?confirm=true`).set(as(admin))).status, 200);
});
