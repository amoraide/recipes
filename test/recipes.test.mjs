import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amountText, combine, multiply } from '../src/client/groceries.mjs';
import { recipePage, safe } from '../src/pages.mjs';
import { applyVariation, problems, versions } from '../src/recipe.mjs';

const line = (list, name) => list.find(({ item }) => item === name)?.amount;
const recipe = (extra) => ({ title: 'Soup', ingredients: [{ amount: 1, item: 'Leek' }], steps: ['Boil it.'], ...extra });

test('the same ingredient from two recipes becomes one line', () => {
  const list = combine([
    [
      { amount: 600, unit: 'g', item: 'Beef mince' },
      { amount: 2, item: 'Onions' },
    ],
    [
      { amount: 0.9, unit: 'kg', item: 'beef mince' },
      { amount: 1, item: 'Onion' },
    ],
  ]);
  assert.equal(list.length, 2);
  assert.equal(line(list, 'Beef mince'), '1.5 kg');
  assert.equal(line(list, 'Onions'), '3');
});

test('amounts that cannot be added stay apart on the same line', () => {
  const list = combine([[{ amount: 2, item: 'Tomatoes' }], [{ amount: 1, unit: 'tin', item: 'Tomato' }]]);
  assert.deepEqual(list, [{ id: 'tomato', item: 'Tomatoes', amount: '2 + 1 tin' }]);
});

test('making a recipe again multiplies the amounts and nothing else', () => {
  const one = [{ amount: 1.5, unit: 'tbsp', item: 'Vinegar' }, { amount: 600, unit: 'g', item: 'Chicken' }, { item: 'Salt' }];
  const list = combine([multiply(one, 2)]);
  assert.equal(line(list, 'Vinegar'), '3 tbsp');
  assert.equal(line(list, 'Chicken'), '1.2 kg');
  assert.equal(line(list, 'Salt'), '');
  assert.equal(one[0].amount, 1.5, 'the recipe itself is left alone');
});

test('words that only look plural are left alone', () => {
  assert.equal(combine([[{ item: 'Hummus' }, { item: 'Peas' }]]).length, 2);
  assert.equal(combine([[{ item: 'Hummus' }]])[0].item, 'Hummus');
});

test('spoons turn into tablespoons only when they fit exactly', () => {
  const spoons = (...amounts) => combine([amounts.map((amount) => ({ amount, unit: 'tsp', item: 'Salt' }))])[0].amount;
  assert.equal(spoons(1, 2), '1 tbsp');
  assert.equal(spoons(2, 2), '4 tsp');
  assert.equal(spoons(0.5), '½ tsp');
});

test('amounts read naturally', () => {
  assert.equal(amountText({ amount: 2, unit: 'tin' }), '2 tins');
  assert.equal(amountText({ amount: 1.5 }), '1½');
  assert.equal(amountText({ item: 'Salt' }), '');
});

test('a variation changes, adds and leaves out ingredients', () => {
  const original = [
    { amount: 2, item: 'Salt' },
    { amount: 1, item: 'Leek' },
    { amount: 1, item: 'Cream' },
  ];
  const result = applyVariation(original, {
    changed: [
      { amount: 1, item: 'salt' },
      { amount: 3, item: 'Potato' },
    ],
    leftOut: ['Cream'],
  });
  assert.deepEqual(result, [
    { amount: 1, item: 'salt' },
    { amount: 1, item: 'Leek' },
    { amount: 3, item: 'Potato' },
  ]);
  assert.equal(original.length, 3);
});

test('a good recipe has no problems and one version per variation', () => {
  const good = recipe({ variations: [{ title: 'With cream', changed: [{ item: 'Cream' }] }] });
  assert.deepEqual(problems(good), []);
  assert.deepEqual(
    versions(good).map(({ id }) => id),
    ['soup', 'soup--with-cream'],
  );
});

test('mistakes are caught', () => {
  const cases = [
    [recipe({ title: '' }), /no title/],
    [recipe({ servings: 2.5 }), /serves must be a whole number/],
    [recipe({ servings: 0 }), /serves must be a whole number/],
    [recipe({ steps: [] }), /steps/],
    [recipe({ ingredients: [{ amount: 1, unit: 'handful', item: 'Leek' }] }), /unknown unit/],
    [recipe({ ingredients: [{ amount: -1, item: 'Leek' }] }), /above 0/],
    [recipe({ review: { rating: 6 } }), /1 to 5/],
    [recipe({ review: { rating: 4.3 } }), /half stars/],
    [recipe({ review: { rating: 5.5 } }), /1 to 5/],
    [recipe({ variations: [{ title: 'A', leftOut: ['Beef'] }] }), /not in the original/],
    [recipe({ variations: [{ title: 'A' }, { title: 'a' }] }), /twice/],
  ];
  for (const [bad, message] of cases) assert.match(problems(bad).join('\n'), message);
});

test('text from a recipe cannot become HTML', () => {
  assert.equal(safe('<img src="x">'), '&lt;img src=&quot;x&quot;&gt;');
});

test('half stars are accepted and shown', () => {
  const half = recipe({ review: { rating: 2.5 } });
  assert.deepEqual(problems(half), []);
  assert.match(recipePage(half), /aria-label="2.5 out of 5">★★½☆☆</);
});
