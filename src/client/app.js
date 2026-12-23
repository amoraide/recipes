// Remembers which recipes were picked, on this device only, and draws the grocery list.
import { combine } from './groceries.mjs';
import { crumbs, pop } from './lively.mjs';

const memory = {};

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

// Returns a function that fetches the recipes and draws the list from them.
function groceries(place) {
  const status = document.querySelector('[role="status"]');
  let all = [];

  // The button that was used is gone after a redraw, so say what happened and move on from it.
  const moveOn = (message, at) => {
    const left = place.querySelectorAll('li.row .button');
    (left[Math.min(at, left.length - 1)] ?? place.querySelector('p')).focus();
    status.textContent = message;
  };

  const draw = () => {
    const picked = load('picked');
    const chosen = all.filter(({ id }) => picked.has(id));
    drawButtons();

    // A tick is for an item and how much of it, so it goes when either no longer applies.
    const combined = combine(chosen.map(({ ingredients }) => ingredients));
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

    const recipes = chosen.map(({ id, title, url }, at) => {
      const remove = element('button', { type: 'button', className: 'button', textContent: 'Remove' });
      remove.setAttribute('aria-label', `Remove ${title}`);
      remove.addEventListener('click', () => {
        toggle('picked', id);
        draw();
        moveOn(`Removed ${title}.`, at);
      });
      return element('li', { className: 'row' }, element('a', { href: url, textContent: title }), remove);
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
      return element('li', {}, element('label', { className: 'tick' }, box, name, amount));
    });
    const clear = element('button', { type: 'button', className: 'button', textContent: 'Start a new list' });
    clear.addEventListener('click', () => {
      save('picked', []);
      save('ticked', []);
      draw();
      moveOn('Started a new list.', 0);
    });

    place.replaceChildren(
      element(
        'section',
        {},
        element('div', { className: 'row tally' }, element('h2', { textContent: 'To buy' }), left),
        element('ul', { className: 'rows' }, ...items),
      ),
      element(
        'section',
        {},
        element('h2', { textContent: 'For these recipes' }),
        element('ul', { className: 'rows' }, ...recipes),
      ),
      clear,
    );
  };

  return async () => {
    try {
      // Always ask the server: an old copy would make a new recipe look deleted.
      const response = await fetch('recipes.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`recipes.json: ${response.status}`);
      all = await response.json();
      // Forget recipes that were renamed or removed, so the count in the menu stays right.
      const picked = load('picked');
      const known = all.filter(({ id }) => picked.has(id)).map(({ id }) => id);
      if (known.length !== picked.size) save('picked', known);
    } catch (error) {
      // Offline after a first load: keep drawing from the recipes already here.
      if (!all.length) throw error;
    }
    draw();
  };
}

const place = document.querySelector('#groceries');
const refresh = place && groceries(place);

function redraw() {
  drawButtons();
  refresh?.().catch(() => {
    place.textContent = 'The list could not be loaded. Check your connection and reload the page.';
  });
}

for (const button of document.querySelectorAll('[data-pick]')) {
  button.addEventListener('click', () => {
    toggle('picked', button.dataset.pick);
    drawButtons();
    for (const count of document.querySelectorAll('[data-count]')) pop(count);
  });
}
// The picks may have changed while this page was away: restored by Back, or changed in another tab.
addEventListener('pageshow', (event) => event.persisted && redraw());
addEventListener('storage', ({ key }) => (key === null || key.startsWith('recipes.')) && redraw());
redraw();
