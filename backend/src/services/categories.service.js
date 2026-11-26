import { prisma } from '../lib/db.js';
import { httpError, isUuid } from '../lib/httpError.js';
import { validateAudience } from '../lib/audience.js';
import { listCategoriesAdmin, getCategoryAdmin, deleteCategory } from './learning.service.js';
import { checkLanguage, freeSlug, slugify } from './courses.service.js';

// /admin/categories (patrick01.md 5.1): the same Category table as /admin/learning/categories, with names and
// descriptions sent per language: { names: { EN, RW, FR? }, descriptions: { EN, RW, FR } }.

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAME_MAX = 100;
const DESCRIPTION_MAX = 2000;

function readPerLanguage(value, field, max, { nullable = false } = {}) {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'INVALID_INPUT', `${field} must be an object: { EN, RW, FR }`);
  const out = {};
  for (const [language, text] of Object.entries(value)) {
    checkLanguage(language);
    if (nullable && (text === null || text === '')) out[language] = null;
    else if (typeof text !== 'string' || !text.trim() || text.length > max) {
      throw httpError(400, 'INVALID_INPUT', `${field}.${language} must be text of at most ${max} characters`);
    } else out[language] = text.trim();
  }
  return out;
}

function extras(body = {}) {
  const data = validateAudience(body);
  if (body.icon !== undefined) {
    if (body.icon !== null && (typeof body.icon !== 'string' || body.icon.length > 100)) throw httpError(400, 'INVALID_INPUT', 'icon must be text of at most 100 characters');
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

async function readSlug(value, exceptId) {
  const slug = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!SLUG_RE.test(slug)) throw httpError(400, 'INVALID_INPUT', 'slug may only contain lowercase letters, numbers and dashes');
  const taken = await prisma.category.findFirst({ where: { slug, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
  if (taken) throw httpError(409, 'SLUG_IN_USE', `A category with slug "${slug}" already exists`);
  return slug;
}

const translationWrites = (categoryId, names, descriptions, existing = []) =>
  [...new Set([...Object.keys(names), ...Object.keys(descriptions)])].map((language) => {
    const current = existing.find((t) => t.language === language);
    const name = names[language] ?? current?.name;
    if (!name) throw httpError(400, 'INVALID_INPUT', `names.${language} is needed before a description in ${language}`);
    const fields = { name, ...(language in descriptions ? { description: descriptions[language] } : {}) };
    return prisma.categoryTranslation.upsert({
      where: { categoryId_language: { categoryId, language } },
      create: { categoryId, language, ...fields },
      update: fields,
    });
  });

export const listCategories = () => listCategoriesAdmin();

/** Body: { slug?, names: { EN, RW, FR? }, descriptions?, icon?, visible?, order?, ageGroups?, genders? } */
export async function createCategory(body = {}) {
  const names = readPerLanguage(body.names, 'names', NAME_MAX);
  const descriptions = readPerLanguage(body.descriptions, 'descriptions', DESCRIPTION_MAX, { nullable: true });
  if (!names.EN || !names.RW) throw httpError(400, 'INVALID_INPUT', 'names.EN and names.RW are required');
  const slug = body.slug ? await readSlug(body.slug) : await freeSlug('category', slugify(names.EN));
  const data = extras(body);
  if (data.order === undefined) {
    const last = await prisma.category.findFirst({ orderBy: { order: 'desc' }, select: { order: true } });
    data.order = last ? last.order + 1 : 0;
  }
  const category = await prisma.category.create({ data: { slug, nameEn: names.EN, nameRw: names.RW, ...data } });
  await prisma.$transaction(translationWrites(category.id, names, descriptions));
  return getCategoryAdmin(category.id);
}

/** Saves the fields sent (same as create). The legacy nameEn / nameRw columns follow names.EN / names.RW. */
export async function updateCategory(id, body = {}) {
  const existing = await getCategoryAdmin(id);
  const names = readPerLanguage(body.names, 'names', NAME_MAX);
  const descriptions = readPerLanguage(body.descriptions, 'descriptions', DESCRIPTION_MAX, { nullable: true });
  const data = extras(body);
  if (body.slug !== undefined) data.slug = await readSlug(body.slug, id);
  if (names.EN) data.nameEn = names.EN;
  if (names.RW) data.nameRw = names.RW;
  const writes = translationWrites(id, names, descriptions, existing.translations);
  if (!Object.keys(data).length && !writes.length) throw httpError(400, 'INVALID_INPUT', 'Nothing to update');
  await prisma.$transaction([...(Object.keys(data).length ? [prisma.category.update({ where: { id }, data })] : []), ...writes]);
  return getCategoryAdmin(id);
}

/** Refused while the category has courses or articles. */
export const removeCategory = (id) => deleteCategory(id, { force: false });

/** Body: { ids }: order = position in the list. Every id must exist. */
export async function reorderCategories(ids) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length || !ids.every(isUuid)) {
    throw httpError(400, 'INVALID_INPUT', 'ids must be a list of category ids, each once');
  }
  const found = await prisma.category.count({ where: { id: { in: ids } } });
  if (found !== ids.length) throw httpError(400, 'INVALID_INPUT', 'Some ids do not match any category');
  await prisma.$transaction(ids.map((id, order) => prisma.category.update({ where: { id }, data: { order } })));
  return listCategoriesAdmin();
}
