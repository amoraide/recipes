// Turns content/ into the finished site. Stops, naming the file, if a recipe is wrong.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { groceriesPage, indexPage, notFoundPage, recipePage } from './pages.mjs';
import { problems, slug, versions } from './recipe.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const RESERVED = ['index', 'groceries', '404'];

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

// Adds a version taken from each file's content to the addresses that ask for it, so a browser
// never pairs a new page with an old saved copy.
async function stamp(target) {
  const read = (name) => readFile(path.join(target, name), 'utf8');
  const version = async (name) =>
    createHash('sha256')
      .update(await read(name))
      .digest('hex')
      .slice(0, 8);

  // The script's imports go first, so that a change to one of them changes the version of app.js.
  let script = await read('app.js');
  for (const name of ['groceries.mjs', 'lively.mjs'])
    script = script.replace(`'./${name}'`, `'./${name}?v=${await version(name)}'`);
  await writeFile(path.join(target, 'app.js'), script);

  const versions = {};
  for (const name of ['design-system.css', 'recipes.css', 'theme.js', 'account.js', 'shared-bar.js', 'app.js'])
    versions[name] = await version(name);
  const address = /(href|src)="(\/?(design-system\.css|recipes\.css|theme\.js|account\.js|shared-bar\.js|app\.js))"/g;
  for (const page of (await readdir(target)).filter((name) => name.endsWith('.html'))) {
    const html = (await read(page)).replace(address, (_, attribute, url, name) => `${attribute}="${url}?v=${versions[name]}"`);
    await writeFile(path.join(target, page), html);
  }
}

export async function build(target = path.join(repo, '_site'), content) {
  const recipes = await readRecipes(content);
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const write = (name, body) => writeFile(path.join(target, name), body);

  // The footer is not a file of the site: it is part of every page.
  const shared = (source) => !source.endsWith('.html');
  await cp(path.join(repo, 'vendor/design-system'), target, { recursive: true, filter: shared });
  await cp(path.join(repo, 'src/client'), target, { recursive: true });
  await cp(path.join(repo, 'media'), path.join(target, 'media'), { recursive: true });
  await write('index.html', indexPage(recipes));
  await write('groceries.html', groceriesPage());
  await write('404.html', notFoundPage());
  await write('recipes.json', JSON.stringify(recipes.flatMap(versions)));
  for (const recipe of recipes) await write(`${slug(recipe.title)}.html`, recipePage(recipe));
  await stamp(target);
}

if (process.argv[1] === import.meta.filename) await build();
