// User side: joining community groups and the user's saved AI chats.
// Run only through `npm test` (TEST_DATABASE_URL). Creates its own rows (RUN) and deletes them.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/db.js';
import { signAccessToken } from '../src/lib/jwt.js';

const app = createApp();
const RUN = `u${Date.now()}`;
const users = [];
const spaces = [];
const as = (token) => ({ Authorization: `Bearer ${token}` });
let female, male, femaleId, girlsSpace, openSpace, session;

before(async () => {
  const f = await prisma.user.create({ data: { email: `f-${RUN}@example.com`, ageBand: 'AGE_15_19', gender: 'FEMALE' } });
  const m = await prisma.user.create({ data: { email: `m-${RUN}@example.com`, ageBand: 'AGE_15_19', gender: 'MALE' } });
  users.push(f.id, m.id);
  femaleId = f.id;
  female = signAccessToken(f);
  male = signAccessToken(m);
  girlsSpace = await prisma.communitySpace.create({ data: { name: `Girls ${RUN}`, description: 'For girls', genders: ['FEMALE'] } });
  openSpace = await prisma.communitySpace.create({ data: { name: `Everyone ${RUN}`, description: 'For all' } });
  spaces.push(girlsSpace.id, openSpace.id);

  session = await prisma.aIChatSession.create({
    data: {
      userId: f.id,
      messages: {
        create: [
          { role: 'USER', content: 'What are the side effects of the implant and how long does it last in the body?', createdAt: new Date(Date.now() - 2000) },
          { role: 'ASSISTANT', content: 'The implant…', createdAt: new Date(Date.now() - 1000) },
        ],
      },
    },
  });
});

after(async () => {
  await prisma.communitySpace.deleteMany({ where: { id: { in: spaces } } });
  await prisma.user.deleteMany({ where: { id: { in: users } } });
  await prisma.$disconnect();
});

test('join, leave, my groups and isMember; a group not for the user is refused', async () => {
  const join = await request(app).post(`/api/v1/community/spaces/${girlsSpace.id}/join`).set(as(female));
  assert.equal(join.status, 200);
  assert.equal((await request(app).post(`/api/v1/community/spaces/${girlsSpace.id}/join`).set(as(female))).status, 200, 'safe to repeat');
  await request(app).post(`/api/v1/community/spaces/${openSpace.id}/join`).set(as(female));

  const refused = await request(app).post(`/api/v1/community/spaces/${girlsSpace.id}/join`).set(as(male));
  assert.equal(refused.status, 403);
  assert.equal(refused.body.error.code, 'AGE_RESTRICTED');
  assert.equal((await request(app).post('/api/v1/community/spaces/00000000-0000-4000-8000-000000000000/join').set(as(male))).status, 404);

  const mine = await request(app).get('/api/v1/community/spaces/mine').set(as(female));
  assert.equal(mine.status, 200);
  assert.deepEqual(mine.body.spaces.map((s) => s.id).sort(), [girlsSpace.id, openSpace.id].sort());

  const all = await request(app).get('/api/v1/community/spaces').set(as(female));
  assert.equal(all.body.spaces.find((s) => s.id === girlsSpace.id).isMember, true);
  assert.equal(all.body.spaces.find((s) => s.id === openSpace.id).memberCount, 1);

  assert.equal((await request(app).delete(`/api/v1/community/spaces/${openSpace.id}/join`).set(as(female))).status, 200);
  const after = await request(app).get('/api/v1/community/spaces').set(as(female));
  assert.equal(after.body.spaces.find((s) => s.id === openSpace.id).isMember, false);
  const maleView = await request(app).get('/api/v1/community/spaces').set(as(male));
  assert.equal(maleView.body.spaces.find((s) => s.id === openSpace.id).isMember, false);
});

test('saved chats: list with a short title, messages, delete; never someone else’s chat', async () => {
  const list = await request(app).get('/api/v1/ai/sessions').set(as(female));
  assert.equal(list.status, 200);
  const mine = list.body.sessions.find((s) => s.id === session.id);
  assert.equal(mine.messageCount, 2);
  assert.ok(mine.title.length <= 60 && mine.title.startsWith('What are the side effects'));

  const messages = await request(app).get(`/api/v1/ai/sessions/${session.id}/messages`).set(as(female));
  assert.deepEqual(messages.body.messages.map((m) => m.role), ['USER', 'ASSISTANT']);

  assert.equal((await request(app).get(`/api/v1/ai/sessions/${session.id}/messages`).set(as(male))).status, 404);
  assert.equal((await request(app).delete(`/api/v1/ai/sessions/${session.id}`).set(as(male))).status, 404);
  assert.equal((await request(app).get('/api/v1/ai/sessions')).status, 401);
  const maleList = await request(app).get('/api/v1/ai/sessions').set(as(male));
  assert.equal(maleList.body.sessions.length, 0);

  assert.equal((await request(app).delete(`/api/v1/ai/sessions/${session.id}`).set(as(female))).status, 200);
  assert.equal(await prisma.aIChatSession.count({ where: { userId: femaleId } }), 0);
});
