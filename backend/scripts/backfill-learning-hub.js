// Moves existing Learning Hub content into the new course tables.
//   1. Every Category gets EN and RW CategoryTranslation rows from its legacy nameEn / nameRw.
//   2. Every category with articles gets one DRAFT course "<slug>-imported" with one lesson per article,
//      so the admin can regroup them into real courses. Nothing is published, so learners see no change.
//
// Preview only (no writes):   npm run db:backfill:learning
// Write to the database:      npm run db:backfill:learning -- --apply
//
// Safe to run again: categories that already have translations and courses that already exist are skipped.
// Old Article / ArticleProgress rows are left untouched; the old /learning routes keep working.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const APPLY = process.argv.includes('--apply');

// Old article format -> new lesson type. A QUIZ article has no questions yet, so it becomes an ARTICLE lesson.
const LESSON_TYPE = { ARTICLE: 'ARTICLE', VIDEO: 'VIDEO', AUDIO: 'AUDIO', QUIZ: 'ARTICLE' };

// Rough reading time: about 150 words a minute, at least 1 minute.
const minutesFor = (text) => Math.max(1, Math.round(String(text).split(/\s+/).filter(Boolean).length / 150));

async function backfillCategoryNames() {
  const categories = await prisma.category.findMany({
    select: { id: true, slug: true, nameEn: true, nameRw: true, translations: { select: { language: true } } },
  });
  let added = 0;
  for (const category of categories) {
    const have = new Set(category.translations.map((t) => t.language));
    const rows = [
      { language: 'EN', name: category.nameEn },
      { language: 'RW', name: category.nameRw },
    ].filter((row) => !have.has(row.language));
    if (!rows.length) continue;
    added += rows.length;
    console.log(`category ${category.slug}: add ${rows.map((r) => r.language).join(', ')} name`);
    if (APPLY) {
      await prisma.categoryTranslation.createMany({ data: rows.map((row) => ({ ...row, categoryId: category.id })) });
    }
  }
  return added;
}

async function backfillArticles() {
  const categories = await prisma.category.findMany({
    where: { articles: { some: {} } },
    select: {
      id: true,
      slug: true,
      nameEn: true,
      nameRw: true,
      articles: { orderBy: { createdAt: 'asc' } },
    },
  });

  let courses = 0;
  let lessons = 0;
  for (const category of categories) {
    const slug = `${category.slug}-imported`;
    if (await prisma.course.findUnique({ where: { slug }, select: { id: true } })) {
      console.log(`course ${slug}: already exists, skipped`);
      continue;
    }
    courses += 1;
    lessons += category.articles.length;
    console.log(`course ${slug}: ${category.articles.length} lesson(s) from articles`);
    if (!APPLY) continue;

    // One nested create: the course, its translations and all lessons are written together or not at all.
    await prisma.course.create({
      data: {
        categoryId: category.id,
        slug,
        status: 'DRAFT',
        translations: {
          create: [
            { language: 'EN', title: `${category.nameEn} (imported articles)`, whatYouLearn: [] },
            { language: 'RW', title: `${category.nameRw} (inyandiko zatumijwe)`, whatYouLearn: [] },
          ],
        },
        lessons: {
          create: category.articles.map((article, order) => ({
            order,
            type: LESSON_TYPE[article.format] ?? 'ARTICLE',
            minutes: minutesFor(article.content),
            // The Cloudinary file still belongs to the article: copy the link only (no publicId),
            // so deleting this lesson never deletes the article's file.
            mediaUrl: article.mediaUrl,
            status: 'DRAFT',
            translations: {
              create: { language: article.language, title: article.title, body: [{ text: article.content }] },
            },
          })),
        },
      },
    });
  }
  return { courses, lessons };
}

async function main() {
  console.log(APPLY ? 'Writing to the database.\n' : 'Preview only. Add --apply to write.\n');
  const names = await backfillCategoryNames();
  const { courses, lessons } = await backfillArticles();
  console.log(
    `\n${APPLY ? 'Done' : 'Would do'}: ${names} category name(s), ${courses} draft course(s), ${lessons} lesson(s).`,
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
