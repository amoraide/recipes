// Adds up ingredients. Used by the build, the browser and the tests.

/** Units that share a kind can be added together. `many` is the word for more than one. */
export const UNITS = {
  g: { kind: 'weight', size: 1 },
  kg: { kind: 'weight', size: 1000 },
  ml: { kind: 'volume', size: 1 },
  l: { kind: 'volume', size: 1000 },
  tsp: { kind: 'spoon', size: 1 },
  tbsp: { kind: 'spoon', size: 3 },
  cup: { kind: 'cup', size: 1, many: 'cups' },
  tin: { kind: 'tin', size: 1, many: 'tins' },
  clove: { kind: 'clove', size: 1, many: 'cloves' },
  bunch: { kind: 'bunch', size: 1, many: 'bunches' },
};

const FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

function number(value, metric) {
  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded);
  const fraction = !metric && FRACTIONS[Math.round((rounded - whole) * 100) / 100];
  return fraction ? `${whole || ''}${fraction}` : String(rounded);
}

/** Writes an amount the way a person would, such as "1.2 kg" or "2 tins". */
export function amountText({ amount, unit }) {
  if (amount == null) return '';
  if (!unit) return number(amount);
  const metric = ['weight', 'volume'].includes(UNITS[unit].kind);
  return `${number(amount, metric)} ${amount > 1 ? (UNITS[unit].many ?? unit) : unit}`;
}

// Uses the largest unit that reads well: 1500 g becomes 1.5 kg, but 4 tsp stays 4 tsp.
function readable(kind, total) {
  if (kind === 'count') return { amount: total };
  const units = Object.entries(UNITS).filter(([, unit]) => unit.kind === kind);
  const [unit, { size }] =
    units.findLast(([, one]) => total >= one.size && (kind !== 'spoon' || total % one.size === 0)) ?? units[0];
  return { amount: total / size, unit };
}

/** The ingredients for making a recipe several times. Those without an amount, such as salt to taste, stay as they are. */
export const multiply = (ingredients, times) =>
  ingredients.map((one) => (one.amount == null ? one : { ...one, amount: one.amount * times }));

/** Combines the ingredients of several recipes into one alphabetical list. */
export function combine(lists) {
  const all = lists.flat();
  const names = new Set(all.map(({ item }) => item.trim().toLowerCase()));
  // "Onion" and "Onions" are one thing, but only when both are really on the list.
  const key = (item) => {
    const name = item.trim().toLowerCase();
    return [name.replace(/es$/, ''), name.replace(/s$/, '')].find((one) => one !== name && names.has(one)) ?? name;
  };

  const groups = new Map();
  for (const { amount, unit, item } of all) {
    const id = key(item);
    const group = groups.get(id) ?? { id, item, totals: new Map() };
    if (item.length > group.item.length) group.item = item;
    if (amount != null) {
      const { kind, size } = unit ? UNITS[unit] : { kind: 'count', size: 1 };
      group.totals.set(kind, (group.totals.get(kind) ?? 0) + amount * size);
    }
    groups.set(id, group);
  }

  return [...groups.values()]
    .map(({ id, item, totals }) => ({
      id,
      item: item.trim(),
      amount: [...totals].map(([kind, total]) => amountText(readable(kind, total))).join(' + '),
    }))
    .sort((a, b) => a.item.localeCompare(b.item));
}
