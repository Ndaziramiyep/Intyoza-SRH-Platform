import { prisma } from '../lib/db.js';
import { httpError, isUuid, paging } from '../lib/httpError.js';

// A user's own saved AI chats (AIChatSession / AIChatMessage). Only ever the user's own chats.

const TITLE_MAX = 60;
const notFound = () => httpError(404, 'NOT_FOUND', 'Chat not found');

const shortTitle = (text) => {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  return clean.length > TITLE_MAX ? `${clean.slice(0, TITLE_MAX - 1)}…` : clean || null;
};

/** The user's chats, newest first: id, language, dates, message count and a short title from the first message. */
export async function listSessions(userId, query = {}) {
  const { page, limit, skip, take } = paging(query, 30);
  const where = { userId };
  const [sessions, total] = await Promise.all([
    prisma.aIChatSession.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip,
      take,
      select: {
        id: true,
        language: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { messages: true } },
        messages: { where: { role: 'USER' }, orderBy: { createdAt: 'asc' }, take: 1, select: { content: true } },
      },
    }),
    prisma.aIChatSession.count({ where }),
  ]);
  return {
    sessions: sessions.map(({ messages, _count, ...s }) => ({ ...s, title: shortTitle(messages[0]?.content), messageCount: _count.messages })),
    total,
    page,
    limit,
  };
}

async function ownSession(id, userId) {
  if (!isUuid(id)) throw notFound();
  const session = await prisma.aIChatSession.findUnique({ where: { id }, select: { id: true, userId: true, language: true, createdAt: true, updatedAt: true } });
  if (!session || session.userId !== userId) throw notFound(); // someone else's chat looks the same as a missing one
  return session;
}

/** Messages of one of the user's chats, oldest first. */
export async function getSessionMessages(id, userId) {
  const own = await ownSession(id, userId);
  const session = { id: own.id, language: own.language, createdAt: own.createdAt, updatedAt: own.updatedAt };
  const messages = await prisma.aIChatMessage.findMany({
    where: { sessionId: id },
    orderBy: { createdAt: 'asc' },
    select: { id: true, role: true, content: true, escalate: true, createdAt: true },
  });
  return { session, messages };
}

/** Deletes one of the user's chats with its messages. */
export async function deleteSession(id, userId) {
  await ownSession(id, userId);
  await prisma.aIChatSession.delete({ where: { id } });
}
