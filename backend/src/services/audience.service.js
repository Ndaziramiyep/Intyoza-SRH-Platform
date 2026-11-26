import { prisma } from '../lib/db.js';
import { httpError } from '../lib/httpError.js';
import { AGE_BANDS, GENDERS, SECTIONS, getAccess, audienceWhere } from '../lib/audience.js';
import { getCategories, getArticles } from './learning.service.js';
import { getMyths } from './myths.service.js';
import { getSpaces } from './community.service.js';

/** What the admin can choose from when targeting content. */
export function audienceOptions() {
  return {
    ageGroups: AGE_BANDS,
    genders: GENDERS,
    sections: SECTIONS,
    rules: [
      'An empty ageGroups or genders list means everyone.',
      'A user sees an item only when both lists match (or are empty).',
      'Articles and courses also follow their category\'s lists.',
      'Guests are age UNKNOWN with no gender: they only see items with no gender tag.',
      'Staff (any role other than USER) see everything.',
    ],
  };
}

/** Published courses this access may see (its own tags and its category's). */
export function visibleCoursesWhere(access) {
  const hidden = access.hiddenCategoryIds || [];
  return {
    status: 'PUBLISHED',
    ...audienceWhere(access),
    category: { is: { visible: true, ...audienceWhere(access), ...(hidden.length ? { id: { notIn: hidden } } : {}) } },
  };
}

/**
 * "See as": everything a learner with this age level and gender would see.
 * `gender` may be left out to see what guests and users without a gender see.
 */
export async function previewAudience({ ageBand = 'UNKNOWN', gender } = {}) {
  if (!AGE_BANDS.includes(ageBand)) throw httpError(400, 'INVALID_INPUT', `ageBand must be one of ${AGE_BANDS.join(', ')}`);
  if (gender !== undefined && gender !== '' && !GENDERS.includes(gender)) {
    throw httpError(400, 'INVALID_INPUT', `gender must be one of ${GENDERS.join(', ')}`);
  }

  const access = await getAccess({ role: 'USER', ageBand, gender: gender || null });
  const can = (section) => access.sections.includes(section);

  const [categories, articles, courses, myths, spaces] = await Promise.all([
    can('LEARNING') ? getCategories(access) : [],
    can('LEARNING') ? getArticles({ access }) : [],
    can('LEARNING')
      ? prisma.course.findMany({
          where: visibleCoursesWhere(access),
          select: {
            id: true,
            slug: true,
            categoryId: true,
            ageGroups: true,
            genders: true,
            translations: { where: { language: 'EN' }, select: { title: true } },
          },
          orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
        })
      : [],
    can('MYTHS') ? getMyths({ access }) : [],
    can('COMMUNITY') ? getSpaces(access) : [],
  ]);

  return {
    audience: { ageBand, gender: gender || null },
    sections: access.sections,
    hiddenCategoryIds: access.hiddenCategoryIds,
    counts: {
      categories: categories.length,
      articles: articles.length,
      courses: courses.length,
      myths: myths.length,
      communitySpaces: spaces.length,
    },
    categories: categories.map((c) => ({ id: c.id, slug: c.slug, nameEn: c.nameEn, ageGroups: c.ageGroups, genders: c.genders })),
    articles: articles.map((a) => ({ id: a.id, title: a.title, categoryId: a.categoryId, language: a.language })),
    courses: courses.map(({ translations, ...c }) => ({ ...c, title: translations[0]?.title ?? null })),
    myths: myths.map((m) => ({ id: m.id, mythText: m.mythText, language: m.language, ageGroups: m.ageGroups, genders: m.genders })),
    communitySpaces: spaces.map((s) => ({ id: s.id, name: s.name, ageGroups: s.ageGroups, genders: s.genders })),
  };
}
