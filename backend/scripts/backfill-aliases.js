// Gives every user without an alias (nickname) a random one like "BraveLion482".
// Users can change it later from their profile. Existing aliases are left untouched.
//
// Preview only (no writes):   npm run db:backfill:aliases
// Write to the database:      npm run db:backfill:aliases -- --apply
//
// Safe to run again: users who already have an alias are skipped.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { generateUniqueAlias } from '../src/lib/alias.js';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

async function main() {
  const users = await prisma.user.findMany({ where: { alias: null }, select: { id: true } });
  console.log(`${users.length} user(s) without an alias${APPLY ? '' : ' (preview, nothing written)'}`);

  let updated = 0;
  for (const user of users) {
    const alias = await generateUniqueAlias(prisma);
    if (APPLY) {
      // Only set it if still empty, in case the user picked one meanwhile.
      const result = await prisma.user.updateMany({ where: { id: user.id, alias: null }, data: { alias } });
      updated += result.count;
    }
  }

  if (APPLY) console.log(`Gave ${updated} user(s) a random alias.`);
  else console.log('Run again with --apply to write.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
