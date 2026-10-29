import fs from 'node:fs';
import path from 'node:path';

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let insideQuotes = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];

    if (insideQuotes) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        insideQuotes = false;
      } else {
        field += character;
      }
      continue;
    }

    if (character === '"' && field.length === 0) {
      insideQuotes = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
    } else {
      field += character;
    }
  }

  if (field.length || row.length) {
    row.push(field);
    if (row.some((value) => value.trim())) rows.push(row);
  }

  if (insideQuotes) throw new Error('CSV contains an unclosed quoted field.');
  return rows;
}

function slugify(value) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function inferCategory(filename) {
  const normalizedName = path.basename(filename, path.extname(filename)).toLowerCase();
  if (normalizedName.includes('ayam')) return { category: 'Ayam', ingredientTag: 'Ayam' };
  if (normalizedName.includes('ikan')) return { category: 'Ikan', ingredientTag: 'Ikan' };
  if (normalizedName.includes('kambing')) return { category: 'Daging', ingredientTag: 'Kambing' };
  if (normalizedName.includes('sapi')) return { category: 'Daging', ingredientTag: 'Sapi' };
  throw new Error('Cannot infer category from filename. Include ayam, ikan, kambing, or sapi in the filename.');
}

function splitList(value) {
  return value.split('--').map((item) => item.trim()).filter(Boolean);
}

function normalizeSourceUrl(value) {
  const sourceUrl = value.trim();
  if (!sourceUrl) return undefined;
  if (/^https?:\/\//i.test(sourceUrl)) return sourceUrl;
  if (sourceUrl.startsWith('/')) return `https://cookpad.com${sourceUrl}`;
  return undefined;
}

function convertRow(row, index, fields, category, ingredientTag) {
  const title = (row[fields.title] || '').trim();
  const ingredients = splitList(row[fields.ingredients] || '');
  const steps = splitList(row[fields.steps] || '');
  if (!title || ingredients.length === 0 || steps.length === 0) return null;

  const sourceUrl = fields.url === undefined ? undefined : normalizeSourceUrl(row[fields.url] || '');
  const sourceId = sourceUrl?.match(/\/(\d+)(?:-|$)/)?.[1];
  const slug = `${slugify(title)}-${sourceId || index + 1}`;

  return {
    slug,
    title,
    category,
    ingredients,
    steps,
    tags: [...new Set([category, ingredientTag])],
    keywords: [...new Set([title.toLowerCase(), category.toLowerCase(), ingredientTag.toLowerCase()])],
    ...(sourceUrl ? { sourceUrl, sourceName: 'Cookpad' } : {}),
  };
}

function main() {
  const [, , inputArgument, outputArgument, ...options] = process.argv;
  if (!inputArgument || !outputArgument) {
    throw new Error('Usage: node scripts/convertRecipeCsv.js <input.csv> <output.json> [--limit=10]');
  }

  const inputPath = path.resolve(process.cwd(), inputArgument);
  const outputPath = path.resolve(process.cwd(), outputArgument);
  const limitOption = options.find((option) => option.startsWith('--limit='));
  const limit = limitOption ? Number(limitOption.slice('--limit='.length)) : Infinity;
  if (!(limit > 0)) throw new Error('--limit must be a positive number.');

  const rawCsv = fs.readFileSync(inputPath, 'utf8').replace(/^\uFEFF/, '');
  const [header = [], ...records] = parseCsv(rawCsv);
  const columnNames = header.map((column) => column.trim().toLowerCase());
  const fields = {
    title: columnNames.indexOf('title'),
    ingredients: columnNames.indexOf('ingredients'),
    steps: columnNames.indexOf('steps'),
    url: columnNames.indexOf('url') >= 0 ? columnNames.indexOf('url') : undefined,
  };
  if ([fields.title, fields.ingredients, fields.steps].some((field) => field < 0)) {
    throw new Error('CSV must contain Title, Ingredients, and Steps columns.');
  }

  const { category, ingredientTag } = inferCategory(inputPath);
  const selectedRecords = records.slice(0, limit);
  const recipes = selectedRecords
    .map((row, index) => convertRow(row, index, fields, category, ingredientTag))
    .filter(Boolean);

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(recipes, null, 2)}\n`, 'utf8');
  console.log(`Converted ${recipes.length} of ${selectedRecords.length} selected rows to ${outputPath}`);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
