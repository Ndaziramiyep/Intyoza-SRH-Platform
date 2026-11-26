import { randomInt } from 'node:crypto';

// The alias is the nickname shown across the app, so users stay anonymous.
// 3–30 characters: letters, numbers and underscore.
export const ALIAS_RE = /^[A-Za-z0-9_]{3,30}$/;

const ADJECTIVES = [
  'Brave', 'Calm', 'Bright', 'Kind', 'Swift', 'Gentle', 'Bold', 'Clever', 'Happy', 'Wise',
  'Quiet', 'Strong', 'Sunny', 'Lucky', 'Cool', 'Smart', 'Free', 'Proud', 'Noble', 'Keen',
  'Wild', 'Warm', 'Steady', 'Hopeful', 'Curious', 'Loyal', 'Mighty', 'Shiny', 'Golden', 'Fresh',
];

const ANIMALS = [
  'Lion', 'Gazelle', 'Eagle', 'Zebra', 'Leopard', 'Giraffe', 'Elephant', 'Falcon', 'Cheetah', 'Hippo',
  'Gorilla', 'Crane', 'Buffalo', 'Panther', 'Rhino', 'Antelope', 'Heron', 'Impala', 'Owl', 'Dolphin',
  'Tiger', 'Fox', 'Hawk', 'Turtle', 'Parrot', 'Otter', 'Kudu', 'Ibis', 'Lynx', 'Swan',
];

const pick = (list) => list[randomInt(list.length)];

/** A random nickname like "BraveLion482" (900,000 combinations). */
export function randomAlias() {
  return `${pick(ADJECTIVES)}${pick(ANIMALS)}${randomInt(100, 1000)}`;
}

/** Whether another user already has this alias (ignoring case). */
export async function isAliasTaken(prisma, alias, exceptUserId) {
  const existing = await prisma.user.findFirst({
    where: { alias: { equals: alias, mode: 'insensitive' }, ...(exceptUserId ? { NOT: { id: exceptUserId } } : {}) },
    select: { id: true },
  });
  return Boolean(existing);
}

/** A random nickname that no user has yet. */
export async function generateUniqueAlias(prisma) {
  for (let i = 0; i < 20; i++) {
    const alias = randomAlias();
    if (!(await isAliasTaken(prisma, alias))) return alias;
  }
  // Practically unreachable; a longer number keeps it unique.
  return `${pick(ADJECTIVES)}${pick(ANIMALS)}${randomInt(100000, 1000000)}`;
}
