// Remembers which recipes were picked, on this device only, and draws the grocery list.
import { combine } from './groceries.mjs';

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
    const on = picked.has(button.dataset.pick);
    button.hidden = false;
    button.setAttribute('aria-pressed', on);
    button.textContent = on ? 'On the list' : 'Add to list';
    button.setAttribute('aria-label', `${button.textContent}: ${button.dataset.title}`);
  }
  for (const count of document.querySelectorAll('[data-count]')) count.textContent = picked.size ? ` (${picked.size})` : '';
}

async function drawList(place) {
  const response = await fetch('recipes.json');
  if (!response.ok) throw new Error(`recipes.json: ${response.status}`);
  const all = await response.json();

  const draw = () => {
    const picked = load('picked');
    const chosen = all.filter(({ id }) => picked.has(id));
    // Forget recipes that were renamed or removed, so the count in the menu stays right.
    if (chosen.length !== picked.size) save('picked', new Set(chosen.map(({ id }) => id)));
    drawButtons();
    if (!chosen.length) {
      place.replaceChildren(
        element('p', { className: 'muted', textContent: 'Nothing picked yet. Add a recipe from the Recipes page.' }),
      );
      return;
    }

    const ticked = load('ticked');
    const recipes = chosen.map(({ id, title, url }) => {
      const remove = element('button', { type: 'button', className: 'button', textContent: 'Remove' });
      remove.setAttribute('aria-label', `Remove ${title}`);
      remove.addEventListener('click', () => {
        toggle('picked', id);
        draw();
      });
      return element('li', { className: 'row' }, element('a', { href: url, textContent: title }), remove);
    });
    const items = combine(chosen.map(({ ingredients }) => ingredients)).map(({ id, item, amount }) => {
      const box = element('input', { type: 'checkbox', checked: ticked.has(id) });
      box.addEventListener('change', () => toggle('ticked', id));
      const name = element('span', { className: 'item', textContent: item });
      return element(
        'li',
        {},
        element('label', { className: 'tick' }, box, name, element('span', { className: 'muted', textContent: amount })),
      );
    });
    const clear = element('button', { type: 'button', className: 'button', textContent: 'Start a new list' });
    clear.addEventListener('click', () => {
      save('picked', []);
      save('ticked', []);
      draw();
    });

    place.replaceChildren(
      element('section', {}, element('h2', { textContent: 'To buy' }), element('ul', { className: 'rows' }, ...items)),
      element(
        'section',
        {},
        element('h2', { textContent: 'For these recipes' }),
        element('ul', { className: 'rows' }, ...recipes),
      ),
      clear,
    );
  };
  draw();
}

for (const button of document.querySelectorAll('[data-pick]')) {
  button.addEventListener('click', () => {
    toggle('picked', button.dataset.pick);
    drawButtons();
  });
}
drawButtons();

const place = document.querySelector('#groceries');
if (place) {
  drawList(place).catch(() => {
    place.textContent = 'The list could not be loaded. Check your connection and reload the page.';
  });
}
