import { PrismaClient } from '@prisma/client';
import fs from 'node:fs';
import path from 'node:path';

const inputPath = process.argv[2] ? path.resolve(process.cwd(), process.argv[2]) : null;
const prisma = new PrismaClient();

function slugify(value) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function toStringArray(value) {
  if (Array.isArray(value)) return value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim());
  if (typeof value !== 'string') return [];

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim());
  } catch {
    return value.split('\n').map((item) => item.trim()).filter(Boolean);
  }

  return [];
}

function normalizeRecipe(record) {
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  const ingredients = toStringArray(record.ingredients);
  const steps = toStringArray(record.steps);
  if (!title || ingredients.length === 0 || steps.length === 0) return null;

  const slug = typeof record.slug === 'string' && record.slug.trim()
    ? slugify(record.slug)
    : slugify(title);
  const category = typeof record.category === 'string' && record.category.trim()
    ? record.category.trim()
    : 'Lainnya';
  const tags = toStringArray(record.tags);
  const keywords = toStringArray(record.keywords);

  return {
    slug,
    title,
    image: typeof record.image === 'string' && /^https?:\/\//i.test(record.image) ? record.image.trim() : null,
    category,
    shortDescription: typeof record.shortDescription === 'string' && record.shortDescription.trim()
      ? record.shortDescription.trim()
      : null,
    ingredients,
    steps,
    tags: [...new Set(tags.length ? tags : [category])],
    keywords: [...new Set(keywords.length ? keywords : [title.toLowerCase(), category.toLowerCase()])],
    sourceUrl: typeof record.sourceUrl === 'string' && record.sourceUrl.trim() ? record.sourceUrl.trim() : null,
    sourceName: typeof record.sourceName === 'string' && record.sourceName.trim() ? record.sourceName.trim() : 'Rasaji',
  };
}

async function main() {
  if (!inputPath) throw new Error('Usage: npm run db:import -- <path-to-recipes.json>');
  if (!fs.existsSync(inputPath)) throw new Error(`Recipe file not found: ${inputPath}`);

  const records = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  if (!Array.isArray(records)) throw new Error('Recipe JSON must contain an array.');

  let imported = 0;
  let skipped = 0;
  for (const record of records) {
    const recipe = normalizeRecipe(record);
    if (!recipe) {
      skipped += 1;
      continue;
    }

    const existing = recipe.sourceUrl
      ? await prisma.recipe.findUnique({ where: { sourceUrl: recipe.sourceUrl }, select: { slug: true } })
      : null;
    const slug = existing?.slug || recipe.slug;
    const data = {
      ...recipe,
      ingredients: JSON.stringify(recipe.ingredients),
      steps: JSON.stringify(recipe.steps),
      tags: JSON.stringify(recipe.tags),
      keywords: JSON.stringify(recipe.keywords),
      sourceType: 'internal',
      status: 'verified',
      isVerified: true,
      updatedAt: new Date(),
    };

    await prisma.recipe.upsert({
      where: { slug },
      update: data,
      create: { ...data, slug, likes: 0, bookmarks: 0, views: 0 },
    });
    imported += 1;
  }

  console.log(`Imported or updated ${imported} recipes; skipped ${skipped} incomplete records.`);
}

main()
  .catch((error) => {
    console.error('Recipe import failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
