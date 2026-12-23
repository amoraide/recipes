// The editing form (.pages.yml) and the build must agree on what a recipe looks like.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';
import { readRecipes } from '../src/build.mjs';
import { UNITS } from '../src/client/groceries.mjs';

const settings = parse(await readFile(path.join(import.meta.dirname, '../.pages.yml'), 'utf8'));
const [recipes] = settings.content;
const field = (fields, name) => fields.find((one) => one.name === name);

/** Paths in a recipe that the form has no field for. Saving in the form would delete them. */
function unknown(fields, value, where = '') {
  return Object.entries(value).flatMap(([name, child]) => {
    const known = field(fields, name);
    if (!known) return [`${where}${name}`];
    if (!known.fields) return [];
    return [child].flat().flatMap((one) => unknown(known.fields, one, `${where}${name}.`));
  });
}

test('the form offers exactly the units the grocery list can add up', () => {
  const variation = field(recipes.fields, 'variations').fields;
  for (const list of [field(recipes.fields, 'ingredients'), field(variation, 'changed')]) {
    assert.deepEqual(field(list.fields, 'unit').options.values.toSorted(), Object.keys(UNITS).toSorted());
  }
});

test('the form has a field for everything in every recipe', async () => {
  const sample = path.join(import.meta.dirname, 'sample');
  for (const recipe of [...(await readRecipes()), ...(await readRecipes(sample))])
    assert.deepEqual(unknown(recipes.fields, recipe), [], recipe.title);
  assert.deepEqual(unknown(recipes.fields, { title: 'Soup', variations: [{ colour: 'red' }] }), ['variations.colour']);
});

test('saving keeps names, emails and photos out of the history', () => {
  assert.equal(recipes.commit.identity, 'app');
  assert.deepEqual(settings.media, []);
});
