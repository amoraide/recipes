// Turns content/ into the finished site. Stops, naming the file, if a recipe is wrong.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { groceriesPage, indexPage, recipePage } from './pages.mjs';
import { problems, slug, versions } from './recipe.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const RESERVED = ['index', 'groceries'];

export async function readRecipes(folder = path.join(repo, 'content')) {
  const recipes = [];
  const wrong = [];
  const seen = new Set(RESERVED);
  for (const file of (await readdir(folder)).filter((name) => name.endsWith('.json')).sort()) {
    const recipe = JSON.parse(await readFile(path.join(folder, file), 'utf8'));
    const found = problems(recipe);
    if (!found.length && seen.has(slug(recipe.title))) found.push(`the title "${recipe.title}" is already used`);
    wrong.push(...found.map((problem) => `${file}: ${problem}`));
    if (!found.length) seen.add(slug(recipe.title));
    recipes.push(recipe);
  }
  if (wrong.length) throw new Error(`Some recipes need fixing:\n${wrong.join('\n')}`);
  return recipes.sort((a, b) => a.title.localeCompare(b.title));
}

export async function build(target = path.join(repo, '_site'), content) {
  const recipes = await readRecipes(content);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const write = (name, body) => writeFile(path.join(target, name), body);

  await cp(path.join(repo, 'vendor/design-system'), target, { recursive: true });
  await cp(path.join(repo, 'src/client'), target, { recursive: true });
  await cp(path.join(repo, 'media'), path.join(target, 'media'), { recursive: true });
  await write('index.html', indexPage(recipes));
  await write('groceries.html', groceriesPage());
  await write('recipes.json', JSON.stringify(recipes.flatMap(versions)));
  for (const recipe of recipes) await write(`${slug(recipe.title)}.html`, recipePage(recipe));
}

if (process.argv[1] === import.meta.filename) await build();
