// Checks recipe files and works out the ingredients of each version.
import { UNITS } from './client/groceries.mjs';

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
const text = (value) => typeof value === 'string' && value.trim() !== '';

export const slug = (title) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

function ingredientProblems(list, where) {
  if (!Array.isArray(list)) return [`${where} must be a list`];
  return list.flatMap(({ amount, unit, item }) => [
    ...(text(item) ? [] : [`${where}: an ingredient has no name`]),
    ...(amount == null || (typeof amount === 'number' && amount > 0) ? [] : [`${where}: the amount of ${item} must be above 0`]),
    ...(!unit || Object.hasOwn(UNITS, unit) ? [] : [`${where}: ${item} uses an unknown unit, "${unit}"`]),
    ...(unit && amount == null ? [`${where}: ${item} has a unit but no amount`] : []),
  ]);
}

function reviewProblems(review, where) {
  if (!review) return [];
  const valid = Number.isInteger(review.rating * 2) && review.rating >= 1 && review.rating <= 5;
  return valid ? [] : [`${where}: the rating must be from 1 to 5, in whole or half stars`];
}

/** Lists everything wrong with a recipe, in words its author can act on. */
export function problems(recipe) {
  const { title, servings, ingredients, steps, review, variations = [] } = recipe;
  const found = [
    ...(text(title) && slug(title) ? [] : ['the recipe has no title']),
    ...(servings == null || (Number.isInteger(servings) && servings > 0) ? [] : ['serves must be a whole number above 0']),
    ...ingredientProblems(ingredients, 'ingredients'),
    ...(Array.isArray(steps) && steps.length && steps.every(text) ? [] : ['steps must be a list of sentences']),
    ...reviewProblems(review, 'review'),
  ];
  const names = new Set();
  for (const variation of variations) {
    const where = `variation "${variation.title}"`;
    const name = text(variation.title) ? slug(variation.title) : '';
    if (!name) found.push('a variation has no title');
    else if (names.has(name)) found.push(`${where} is there twice`);
    names.add(name);
    found.push(...ingredientProblems(variation.changed ?? [], where), ...reviewProblems(variation.review, where));
    for (const item of variation.leftOut ?? []) {
      if (!ingredients?.some((one) => text(one.item) && same(one.item, item))) {
        found.push(`${where} leaves out ${item}, which is not in the original`);
      }
    }
  }
  return found;
}

/** The original's ingredients with one variation's changes applied. */
export function applyVariation(ingredients, { changed = [], leftOut = [] }) {
  const kept = ingredients
    .filter(({ item }) => !leftOut.some((gone) => same(gone, item)))
    .map((one) => changed.find(({ item }) => same(item, one.item)) ?? one);
  const added = changed.filter(({ item }) => !ingredients.some((one) => same(one.item, item)));
  return [...kept, ...added];
}

/** Everything that can be cooked: the original first, then each variation. */
export function versions(recipe) {
  const id = slug(recipe.title);
  const { servings } = recipe;
  return [
    { id, title: recipe.title, url: `${id}.html`, servings, ingredients: recipe.ingredients },
    ...(recipe.variations ?? []).map((variation) => ({
      id: `${id}--${slug(variation.title)}`,
      title: `${recipe.title}: ${variation.title}`,
      url: `${id}.html#${slug(variation.title)}`,
      servings,
      ingredients: applyVariation(recipe.ingredients, variation),
    })),
  ];
}
