import { prisma } from '../lib/db.js';
import { ageRestricted, audienceWhere, canSeeAudience, validateAudience } from '../lib/audience.js';
import { uploadMedia, deleteMedia } from '../lib/cloudinary.js';
import { youtubeFields, withVideo } from '../lib/youtube.js';

const LANGUAGES = ['EN', 'RW'];
const FORMATS = ['ARTICLE', 'VIDEO', 'AUDIO', 'QUIZ'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// The Cloudinary id is internal: never sent to the app.
const HIDDEN = { mediaPublicId: true };
const KIND_TO_TYPE = { image: 'IMAGE', video: 'VIDEO' };
const TYPE_TO_KIND = { IMAGE: 'image', VIDEO: 'video' };

function httpError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

const notFound = () => httpError(404, 'NOT_FOUND', 'Article not found');

// multipart/form-data sends every value as text
const toBoolean = (value) => (value === 'true' ? true : value === 'false' ? false : value);

/**
 * Keeps only the article fields an admin may set, and checks their values.
 * The media link is never taken from the request: it is set from the uploaded file.
 */
function articleData(body = {}) {
  const data = {};
  if (body.categoryId !== undefined) {
    if (!UUID_RE.test(String(body.categoryId))) throw httpError(400, 'INVALID_INPUT', 'categoryId must be a valid id');
    data.categoryId = body.categoryId;
  }
  if (body.language !== undefined) {
    if (!LANGUAGES.includes(body.language)) throw httpError(400, 'INVALID_INPUT', `language must be one of ${LANGUAGES.join(', ')}`);
    data.language = body.language;
  }
  if (body.format !== undefined) {
    if (!FORMATS.includes(body.format)) throw httpError(400, 'INVALID_INPUT', `format must be one of ${FORMATS.join(', ')}`);
    data.format = body.format;
  }
  for (const field of ['title', 'content']) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== 'string' || !body[field].trim()) throw httpError(400, 'INVALID_INPUT', `${field} cannot be empty`);
      data[field] = body[field];
    }
  }
  Object.assign(data, validateAudience(body));
  for (const field of ['isLowData', 'published']) {
    if (body[field] !== undefined) {
      const value = toBoolean(body[field]);
      if (typeof value !== 'boolean') throw httpError(400, 'INVALID_INPUT', `${field} must be true or false`);
      data[field] = value;
    }
  }
  return data;
}

async function assertCategoryExists(categoryId) {
  if (categoryId === undefined) return;
  const category = await prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } });
  if (!category) {
    throw httpError(
      400,
      'INVALID_INPUT',
      'categoryId does not match any category. Use an id from GET /api/v1/learning/categories, or create a category first with POST /api/v1/admin/learning/categories',
    );
  }
}

/**
 * Uploads the file to Cloudinary, saves the article with its link, and removes the
 * upload again if saving fails. `save(mediaFields)` does the database write.
 */
async function saveWithMedia(file, save) {
  if (!file) return save({});

  const { url, publicId } = await uploadMedia(file.path, file.kind);
  try {
    return await save({ mediaUrl: url, mediaType: KIND_TO_TYPE[file.kind], mediaPublicId: publicId });
  } catch (err) {
    await deleteMedia(publicId, file.kind);
    throw err;
  }
}

// Learning Hub topics (category ids) an admin has hidden from the user's age level
const hiddenTopics = (access) => access?.hiddenCategoryIds || [];

const AUDIENCE = { ageGroups: true, genders: true };
const CATEGORY_CHECK = { ...AUDIENCE, visible: true };

/** Whether the user may see this article: its topic is not hidden, and both the topic's and the article's audience match. */
function canSeeArticle(access, article) {
  return (
    (access?.unrestricted || article.category?.visible !== false) &&
    !hiddenTopics(access).includes(article.categoryId) &&
    canSeeAudience(access, article.category) &&
    canSeeAudience(access, article)
  );
}

/** Prisma filter: articles this user may see (the article's own tags and its category's tags). */
function visibleArticlesWhere(access) {
  if (!access || access.unrestricted) return {};
  const hidden = hiddenTopics(access);
  return {
    AND: [
      audienceWhere(access),
      { category: { is: { visible: true, ...audienceWhere(access), ...(hidden.length ? { id: { notIn: hidden } } : {}) } } },
    ],
  };
}

async function findPublishedArticle(id, access) {
  if (!UUID_RE.test(String(id))) throw notFound();
  const article = await prisma.article.findUnique({
    where: { id },
    select: { id: true, published: true, categoryId: true, ...AUDIENCE, category: { select: CATEGORY_CHECK } },
  });
  if (!article || !article.published) throw notFound();
  if (!canSeeArticle(access, article)) throw ageRestricted();
  return article;
}

// --- Public ---

export async function getCategories(access) {
  const hidden = hiddenTopics(access);
  return prisma.category.findMany({
    where: {
      ...(access?.unrestricted ? {} : { visible: true }),
      ...audienceWhere(access),
      ...(hidden.length ? { id: { notIn: hidden } } : {}),
    },
    orderBy: [{ order: 'asc' }, { nameEn: 'asc' }],
  });
}

export async function getArticles({ access, categoryId, language, isLowData } = {}) {
  const where = { published: true, ...visibleArticlesWhere(access) };
  if (categoryId) where.categoryId = categoryId;
  if (language) where.language = language;
  if (isLowData !== undefined) where.isLowData = isLowData;

  return prisma.article.findMany({
    where,
    select: {
      id: true,
      title: true,
      format: true,
      mediaUrl: true,
      mediaType: true,
      isLowData: true,
      language: true,
      categoryId: true,
      youtubeId: true,
    },
    orderBy: { createdAt: 'desc' },
  }).then((articles) => articles.map(withVideo));
}

export async function getArticleById(id, access) {
  if (!UUID_RE.test(String(id))) throw notFound();
  const article = await prisma.article.findUnique({
    where: { id, published: true },
    include: { category: true },
    omit: HIDDEN,
  });

  if (!article) throw notFound();
  if (!canSeeArticle(access, article)) throw ageRestricted();
  return withVideo(article);
}

// --- Learner progress ---

/** Marks an article as started. Does not undo a completed article. */
export async function startArticle(userId, articleId, access) {
  await findPublishedArticle(articleId, access);
  return prisma.articleProgress.upsert({
    where: { userId_articleId: { userId, articleId } },
    create: { userId, articleId },
    update: {},
  });
}

export async function completeArticle(userId, articleId, access) {
  await findPublishedArticle(articleId, access);
  const completedAt = new Date();
  return prisma.articleProgress.upsert({
    where: { userId_articleId: { userId, articleId } },
    create: { userId, articleId, status: 'COMPLETED', completedAt },
    update: { status: 'COMPLETED', completedAt },
  });
}

export async function getMyLearning(userId) {
  return prisma.articleProgress.findMany({
    where: { userId },
    include: {
      article: { select: { id: true, title: true, format: true, mediaUrl: true, mediaType: true, language: true, categoryId: true } },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

// --- Admin ---

/** Optional YouTube video (youtubeUrl). An article with a video is not low-data. */
async function articleYoutube(body = {}) {
  const youtube = await youtubeFields(body);
  if (!youtube) return {};
  return youtube.youtubeId ? { ...youtube, isLowData: false } : youtube;
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Optional category fields an admin may set: icon, order, visible, ageGroups, genders. */
function categoryExtras(body = {}) {
  const data = validateAudience(body);
  if (body.icon !== undefined) {
    if (body.icon !== null && (typeof body.icon !== 'string' || body.icon.length > 100)) {
      throw httpError(400, 'INVALID_INPUT', 'icon must be text of at most 100 characters');
    }
    data.icon = body.icon || null;
  }
  if (body.order !== undefined) {
    if (!Number.isInteger(body.order) || body.order < 0) throw httpError(400, 'INVALID_INPUT', 'order must be a whole number from 0');
    data.order = body.order;
  }
  if (body.visible !== undefined) {
    if (typeof body.visible !== 'boolean') throw httpError(400, 'INVALID_INPUT', 'visible must be true or false');
    data.visible = body.visible;
  }
  return data;
}

export async function createCategory(body = {}) {
  const { slug, nameEn, nameRw } = body;
  for (const [field, value] of Object.entries({ slug, nameEn, nameRw })) {
    if (typeof value !== 'string' || !value.trim()) throw httpError(400, 'INVALID_INPUT', `${field} is required`);
  }
  const cleanSlug = slug.trim().toLowerCase();
  if (!SLUG_RE.test(cleanSlug)) {
    throw httpError(400, 'INVALID_INPUT', 'slug may only contain lowercase letters, numbers and dashes (e.g. "contraception")');
  }
  const existing = await prisma.category.findUnique({ where: { slug: cleanSlug }, select: { id: true } });
  if (existing) throw httpError(409, 'SLUG_IN_USE', `A category with slug "${cleanSlug}" already exists`);

  const extra = categoryExtras(body);
  return prisma.category.create({
    data: {
      slug: cleanSlug,
      nameEn: nameEn.trim(),
      nameRw: nameRw.trim(),
      ...extra,
      translations: {
        create: [
          { language: 'EN', name: nameEn.trim() },
          { language: 'RW', name: nameRw.trim() },
        ],
      },
    },
  });
}

/** `file` is the optional uploaded image or video (req.file). */
export async function createArticle(body, file) {
  const data = { ...articleData(body), ...(await articleYoutube(body)) };
  for (const field of ['categoryId', 'language', 'title', 'content']) {
    if (data[field] === undefined) throw httpError(400, 'INVALID_INPUT', `${field} is required`);
  }
  await assertCategoryExists(data.categoryId);

  return withVideo(await saveWithMedia(file, (media) => prisma.article.create({ data: { ...data, ...media }, omit: HIDDEN })));
}

/** Every article, including unpublished ones, with how many people are learning each. */
export async function getAllArticles() {
  const articles = await prisma.article.findMany({
    omit: HIDDEN,
    include: {
      category: { select: { id: true, slug: true, nameEn: true, nameRw: true } },
      _count: { select: { learners: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  return articles.map(({ _count, ...article }) => withVideo({ ...article, learnerCount: _count.learners }));
}

/**
 * `file` (req.file) replaces the article's image/video; `removeMedia: true` removes it.
 * The old file is deleted from Cloudinary once it is no longer used.
 */
export async function updateArticle(id, body = {}, file) {
  if (!UUID_RE.test(String(id))) throw notFound();
  const data = { ...articleData(body), ...(await articleYoutube(body)) };
  const removeMedia = toBoolean(body.removeMedia) === true;
  if (file && removeMedia) throw httpError(400, 'INVALID_INPUT', 'Send either a media file or removeMedia, not both');
  if (!Object.keys(data).length && !file && !removeMedia) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');

  const existing = await prisma.article.findUnique({
    where: { id },
    select: { id: true, mediaType: true, mediaPublicId: true },
  });
  if (!existing) throw notFound();
  await assertCategoryExists(data.categoryId);

  if (removeMedia) Object.assign(data, { mediaUrl: null, mediaType: null, mediaPublicId: null });
  const article = await saveWithMedia(file, (media) =>
    prisma.article.update({ where: { id }, data: { ...data, ...media }, omit: HIDDEN }),
  );

  if ((file || removeMedia) && existing.mediaPublicId) {
    await deleteMedia(existing.mediaPublicId, TYPE_TO_KIND[existing.mediaType]);
  }
  return withVideo(article);
}

/** Deletes the article, its learner progress records, and its image/video on Cloudinary. */
export async function deleteArticle(id) {
  if (!UUID_RE.test(String(id))) throw notFound();
  const existing = await prisma.article.findUnique({
    where: { id },
    select: { id: true, mediaType: true, mediaPublicId: true },
  });
  if (!existing) throw notFound();
  await prisma.article.delete({ where: { id } });
  if (existing.mediaPublicId) await deleteMedia(existing.mediaPublicId, TYPE_TO_KIND[existing.mediaType]);
}

export async function getArticleLearners(articleId) {
  if (!UUID_RE.test(String(articleId))) throw notFound();
  const article = await prisma.article.findUnique({ where: { id: articleId }, select: { id: true, title: true } });
  if (!article) throw notFound();

  const learners = await prisma.articleProgress.findMany({
    where: { articleId },
    select: {
      status: true,
      startedAt: true,
      completedAt: true,
      user: { select: { id: true, email: true, alias: true } },
    },
    orderBy: { startedAt: 'desc' },
  });

  const completed = learners.filter((l) => l.status === 'COMPLETED').length;
  return {
    article,
    summary: { total: learners.length, inProgress: learners.length - completed, completed },
    learners,
  };
}

// --- Admin: categories ---

const categoryNotFound = () => httpError(404, 'NOT_FOUND', 'Category not found');
const CATEGORY_ADMIN_INCLUDE = {
  translations: { orderBy: { language: 'asc' } },
  _count: { select: { articles: true, courses: true } },
};

/** Every category (hidden ones too) with names in each language and how many articles and courses it has. */
export async function listCategoriesAdmin() {
  return prisma.category.findMany({ include: CATEGORY_ADMIN_INCLUDE, orderBy: [{ order: 'asc' }, { nameEn: 'asc' }] });
}

export async function getCategoryAdmin(id) {
  if (!UUID_RE.test(String(id))) throw categoryNotFound();
  const category = await prisma.category.findUnique({ where: { id }, include: CATEGORY_ADMIN_INCLUDE });
  if (!category) throw categoryNotFound();
  return category;
}

/**
 * Body (all optional): { slug, nameEn, nameRw, descriptionEn, descriptionRw, icon, order, visible, ageGroups, genders }.
 * Names are saved in CategoryTranslation and in the old nameEn / nameRw columns (still read by /learning).
 */
export async function updateCategory(id, body = {}) {
  const existing = await getCategoryAdmin(id);
  const data = categoryExtras(body);

  if (body.slug !== undefined) {
    const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
    if (!SLUG_RE.test(slug)) throw httpError(400, 'INVALID_INPUT', 'slug may only contain lowercase letters, numbers and dashes');
    const taken = await prisma.category.findFirst({ where: { slug, NOT: { id } }, select: { id: true } });
    if (taken) throw httpError(409, 'SLUG_IN_USE', `A category with slug "${slug}" already exists`);
    data.slug = slug;
  }

  const translations = [];
  for (const language of ['EN', 'RW']) {
    const suffix = language === 'EN' ? 'En' : 'Rw';
    const name = body[`name${suffix}`];
    const description = body[`description${suffix}`];
    if (name === undefined && description === undefined) continue;
    if (name !== undefined && (typeof name !== 'string' || !name.trim())) {
      throw httpError(400, 'INVALID_INPUT', `name${suffix} cannot be empty`);
    }
    if (description !== undefined && description !== null && typeof description !== 'string') {
      throw httpError(400, 'INVALID_INPUT', `description${suffix} must be text`);
    }
    if (name !== undefined) data[`name${suffix}`] = name.trim();
    const current = existing.translations.find((t) => t.language === language);
    const fields = {
      name: name !== undefined ? name.trim() : current?.name ?? existing[`name${suffix}`],
      ...(description !== undefined ? { description: description?.trim() || null } : {}),
    };
    translations.push(
      prisma.categoryTranslation.upsert({
        where: { categoryId_language: { categoryId: id, language } },
        create: { categoryId: id, language, ...fields },
        update: fields,
      }),
    );
  }

  if (!Object.keys(data).length && !translations.length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  await prisma.$transaction([prisma.category.update({ where: { id }, data }), ...translations]);
  return getCategoryAdmin(id);
}

/**
 * Deletes a category. Refused while it has courses (delete or move them first), and while it has
 * articles unless `force` is true (then its articles, their progress and media are deleted too).
 */
export async function deleteCategory(id, { force = false } = {}) {
  const category = await getCategoryAdmin(id);
  if (category._count.courses > 0) {
    throw httpError(409, 'CATEGORY_NOT_EMPTY', `This category has ${category._count.courses} course(s). Delete or move them first`);
  }
  if (category._count.articles > 0 && !force) {
    throw httpError(
      409,
      'CATEGORY_NOT_EMPTY',
      `This category has ${category._count.articles} article(s). Move them, or send ?force=true to delete them too`,
    );
  }
  const media = await prisma.article.findMany({
    where: { categoryId: id, mediaPublicId: { not: null } },
    select: { mediaPublicId: true, mediaType: true },
  });
  await prisma.category.delete({ where: { id } }); // articles and their progress are deleted with it (cascade)
  for (const m of media) await deleteMedia(m.mediaPublicId, TYPE_TO_KIND[m.mediaType]);
}

// --- Admin: one article ---

export async function getArticleAdmin(id) {
  if (!UUID_RE.test(String(id))) throw notFound();
  const article = await prisma.article.findUnique({
    where: { id },
    omit: HIDDEN,
    include: {
      category: { select: { id: true, slug: true, nameEn: true, nameRw: true, ageGroups: true, genders: true, visible: true } },
      _count: { select: { learners: true } },
    },
  });
  if (!article) throw notFound();
  const { _count, ...rest } = article;
  return withVideo({ ...rest, learnerCount: _count.learners });
}
