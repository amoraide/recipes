// Remembers which recipes were picked, on this device only, and draws the grocery list.
import { combine, multiply } from './groceries.mjs';
import { crumbs, pop } from './lively.mjs';

const memory = {};
const MOST = 20;

function load(name) {
  try {
    const saved = JSON.parse(localStorage.getItem(`recipes.${name}`));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set(memory[name]);
  }
}

function save(name, values) {
  memory[name] = [...values];
  try {
    localStorage.setItem(`recipes.${name}`, JSON.stringify(memory[name]));
  } catch {
    // Storage is blocked: the choice lasts until the page closes.
  }
}

// How many times to make each recipe. One is the default, so only higher numbers are kept.
function loadTimes() {
  const whole = (times) => Number.isInteger(times) && times > 1 && times <= MOST;
  return new Map([...load('times')].filter((one) => Array.isArray(one) && whole(one[1])));
}

function saveTimes(id, times) {
  const all = loadTimes().set(id, times);
  save(
    'times',
    [...all].filter(([, one]) => one > 1),
  );
}

function toggle(name, id) {
  const values = load(name);
  if (!values.delete(id)) values.add(id);
  save(name, values);
}

function element(tag, properties = {}, ...children) {
  const made = Object.assign(document.createElement(tag), properties);
  made.append(...children);
  return made;
}

const servingsText = (count) => `${count} ${count === 1 ? 'serving' : 'servings'}`;

function drawButtons() {
  const picked = load('picked');
  for (const button of document.querySelectorAll('[data-pick]')) {
    button.hidden = false;
    const on = picked.has(button.dataset.pick);
    button.setAttribute('aria-pressed', on);
    button.textContent = on ? 'On the list' : 'Add to list';
    button.setAttribute('aria-label', `${button.textContent}: ${button.dataset.title}`);
  }
  for (const count of document.querySelectorAll('[data-count]')) count.textContent = picked.size ? ` (${picked.size})` : '';
}

function blocked() {
  try {
    localStorage.getItem('recipes.picked');
    return false;
  } catch {
    return true;
  }
}

// Always ask the server: an old copy would make a new recipe look deleted.
// The 404 page is served at any depth, so the address starts from this script's own.
async function fetchRecipes() {
  const response = await fetch(new URL('recipes.json', import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error(`recipes.json: ${response.status}`);
  return response.json();
}

// Forget recipes that were renamed or removed, so the count in the menu stays right.
function forget(all) {
  const picked = load('picked');
  const known = all.filter(({ id }) => picked.has(id)).map(({ id }) => id);
  if (known.length !== picked.size) save('picked', known);
}

// Returns a function that fetches the recipes and draws the list from them.
function groceries(place) {
  const status = document.querySelector('[role="status"]');
  let all = [];
  let amounts = new Map();

  // The button that was used is gone after a redraw, so say what happened and move on from it.
  const moveOn = (message, at) => {
    const left = place.querySelectorAll('.remove');
    (left[Math.min(at, left.length - 1)] ?? place.querySelector('p')).focus();
    status.textContent = message;
  };

  // The amounts that a change made different pop, so that it is clear what it did.
  const popChanged = (before) => {
    for (const [id, { text, shown }] of amounts) if (before.has(id) && before.get(id).text !== text) pop(shown, 1.25);
  };

  // The buttons that change how many times a recipe is made.
  const stepper = ({ id, title, servings }, times) => {
    const change = (by, sign, words) => {
      const button = element('button', { type: 'button', className: 'button', textContent: sign });
      const possible = times + by >= 1 && times + by <= MOST;
      button.setAttribute('aria-label', `${words}: ${title}`);
      // Not `disabled`, which would throw a keyboard user off the button at the limit.
      button.setAttribute('aria-disabled', !possible);
      button.addEventListener('click', () => {
        if (!possible) return;
        const before = amounts;
        saveTimes(id, times + by);
        draw();
        popChanged(before);
        const group = [...place.querySelectorAll('.times')].find((one) => one.dataset.id === id);
        pop(group.querySelector('.number'));
        group.querySelector(by < 0 ? '.button' : '.button:last-child').focus();
        const total = servings ? `, ${servingsText(servings * (times + by))}` : '';
        status.textContent = `${title}: ${times + by} times the recipe${total}.`;
      });
      return button;
    };
    const number = element('span', { className: 'number', textContent: `${times}×` });
    const group = element('span', { className: 'times' }, change(-1, '−', 'Make less'), number, change(1, '+', 'Make more'));
    group.dataset.id = id;
    group.role = 'group';
    group.ariaLabel = `How many times to make ${title}`;
    return group;
  };

  const draw = () => {
    const picked = load('picked');
    const chosen = all.filter(({ id }) => picked.has(id));
    drawButtons();

    // A tick is for an item and how much of it, so it goes when either no longer applies.
    const times = loadTimes();
    const combined = combine(chosen.map(({ id, ingredients }) => multiply(ingredients, times.get(id) ?? 1)));
    amounts = new Map();
    const tickKey = ({ id, amount }) => JSON.stringify([id, amount]);
    const stored = load('ticked');
    const ticked = new Set(combined.map(tickKey).filter((key) => stored.has(key)));
    if (ticked.size !== stored.size) save('ticked', ticked);

    if (!chosen.length) {
      const textContent = blocked()
        ? 'Your browser is blocking storage, so picks cannot be kept. Allow storage for this site, then reload.'
        : 'Nothing picked yet. Add a recipe from the Recipes page.';
      place.replaceChildren(element('p', { className: 'muted', tabIndex: -1, textContent }));
      return;
    }

    const recipes = chosen.map((recipe, at) => {
      const { id, title, url, servings } = recipe;
      const many = times.get(id) ?? 1;
      const remove = element('button', { type: 'button', className: 'button remove', textContent: 'Remove' });
      remove.setAttribute('aria-label', `Remove ${title}`);
      remove.addEventListener('click', () => {
        toggle('picked', id);
        draw();
        moveOn(`Removed ${title}.`, at);
      });
      const name = element('span', {}, element('a', { href: url, textContent: title }));
      if (servings) name.append(element('span', { className: 'servings muted', textContent: servingsText(servings * many) }));
      const controls = element('span', { className: 'controls' }, stepper(recipe, many), remove);
      return element('li', { className: 'row' }, name, controls);
    });
    const left = element('p', { className: 'left muted' });
    const countLeft = () => {
      const count = combined.length - load('ticked').size;
      left.textContent = count ? `${count} left` : 'All done!';
      return count;
    };
    countLeft();
    const items = combined.map((one) => {
      const key = tickKey(one);
      const box = element('input', { type: 'checkbox', checked: ticked.has(key) });
      box.addEventListener('change', () => {
        toggle('ticked', key);
        const count = countLeft();
        pop(left, 1.2);
        status.textContent = count ? '' : 'All done! Everything is ticked.';
        if (!box.checked) return;
        pop(box);
        crumbs(box, count ? 8 : 28);
        if (!count) crumbs(left, 28);
      });
      const name = element('span', { className: 'item', textContent: one.item });
      const amount = element('span', { className: 'muted', textContent: one.amount });
      amounts.set(one.id, { text: one.amount, shown: amount });
      return element('li', {}, element('label', { className: 'tick' }, box, name, amount));
    });
    const clear = element('button', { type: 'button', className: 'button', textContent: 'Start a new list' });
    clear.addEventListener('click', () => {
      save('picked', []);
      save('ticked', []);
      save('times', []);
      draw();
      moveOn('Started a new list.', 0);
    });

    place.replaceChildren(
      element(
        'section',
        {},
        element('h2', { textContent: 'For these recipes' }),
        element('ul', { className: 'rows' }, ...recipes),
      ),
      element(
        'section',
        {},
        element('div', { className: 'row tally' }, element('h2', { textContent: 'To buy' }), left),
        element('ul', { className: 'rows' }, ...items),
      ),
      clear,
    );
  };

  return async () => {
    try {
      all = await fetchRecipes();
      forget(all);
    } catch (error) {
      // Offline after a first load: keep drawing from the recipes already here.
      if (!all.length) throw error;
    }
    draw();
  };
}

const place = document.querySelector('#groceries');
const refresh = place && groceries(place);

// Pages without the list still count the picks, so they forget removed recipes too.
async function tidy() {
  if (!load('picked').size) return;
  forget(await fetchRecipes());
  drawButtons();
}

function redraw() {
  drawButtons();
  if (!refresh) return tidy().catch(() => {}); // Offline: the count is tidied next time.
  refresh().catch(() => {
    place.textContent = 'The list could not be loaded. Check your connection and reload the page.';
  });
}

for (const button of document.querySelectorAll('[data-pick]')) {
  button.addEventListener('click', () => {
    toggle('picked', button.dataset.pick);
    saveTimes(button.dataset.pick, 1);
    drawButtons();
    for (const count of document.querySelectorAll('[data-count]')) pop(count);
  });
}
// The picks may have changed while this page was away: restored by Back, or changed in another tab.
addEventListener('pageshow', (event) => event.persisted && redraw());
addEventListener('storage', ({ key }) => (key === null || key.startsWith('recipes.')) && redraw());
redraw();
