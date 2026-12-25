// Writes the HTML pages. Every value from a recipe file goes through `safe`.
import { readFileSync } from 'node:fs';
import { amountText } from './client/groceries.mjs';
import { slug, versions } from './recipe.mjs';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const safe = (value) => String(value).replace(/[&<>"']/g, (one) => ENTITIES[one]);

const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self' https://auth.amoraide.dev; base-uri 'none'; form-action 'none'";

export const SITE = 'https://recipes.amoraide.dev/';
const HOME = 'https://amoraide.dev';
const GAME = 'https://game.amoraide.dev/';
const ACCOUNT = 'https://auth.amoraide.dev/';
// The links to every project, the same on each, copied from the design-system project.
const FOOTER = readFileSync(new URL('../vendor/design-system/footer.html', import.meta.url), 'utf8').trim();

// On every recipe. The temperature is the UK's official advice.
const SAFETY =
  "I don't list allergens, so check the labels of what you use. Cook chicken, pork and mince until the middle reaches 70°C for 2 minutes, and marinate meat in the fridge.";

// What a link to the page shows when it is shared. The list's address is the folder itself.
const sharing = (file, title, description) => {
  const url = SITE + (file === 'index.html' ? '' : file);
  const og = Object.entries({ type: 'website', title, description, url });
  return `<link rel="canonical" href="${safe(url)}">
  ${og.map(([name, value]) => `<meta property="og:${name}" content="${safe(value)}">`).join('\n  ')}
  <meta name="twitter:card" content="summary">`;
};

// `file` is the page's own name. Without one the page is not listed or shared (404), and `root`
// makes its links work from any depth.
function page({ file, title, description, current, body, root = '' }) {
  // A recipe has no tab of its own: it belongs to the first one.
  const mark = (to) =>
    to === current ? ' aria-current="page"' : file && !current && to === 'index.html' ? ' aria-current="true"' : '';
  const tab = (to, name) => `<a href="${root}${to}"${mark(to)}>${name}</a>`;
  return `<!doctype html>
<html lang="en" data-accent="teal" data-moves>
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${POLICY}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${safe(title)}</title>
  <meta name="description" content="${safe(description)}">
  ${file ? sharing(file, title, description) : '<meta name="robots" content="noindex">'}
  <link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="${root}design-system.css">
  <link rel="stylesheet" href="${root}recipes.css">
  <script src="${root}theme.js"></script>
  <script src="${root}account.js" defer></script>
  <script type="module" src="${root}app.js"></script>
</head>
<body>
  <header>
    <nav aria-label="Main">
      <a class="name" href="${HOME}/">Angelo<span> Romualdo</span></a>
      <a href="${HOME}/">Home</a>
      <a href="${HOME}/about.html">About</a>
      <button type="button" popovertarget="menu" aria-current="true">Projects</button>
      <div class="menu" id="menu" popover>
        <p id="menu-recipes">Recipes</p>
        <ul aria-labelledby="menu-recipes">
          <li><a href="${HOME}/recipes-details.html">Project details</a></li>
          <li><a href="${SITE}" aria-current="${current === 'index.html' ? 'page' : 'true'}">Open recipes</a></li>
        </ul>
        <p id="menu-swarm-503">Swarm 503</p>
        <ul aria-labelledby="menu-swarm-503">
          <li><a href="${HOME}/swarm-503-details.html">Project details</a></li>
          <li><a href="${HOME}/swarm-503-leaderboards.html">Leaderboards</a></li>
          <li><a href="${GAME}">Play</a></li>
        </ul>
      </div>
    </nav>
    <a class="account" href="${ACCOUNT}">Sign in</a>
  </header>
  <main>
<nav class="tabs" aria-label="Recipes">
  ${tab('index.html', 'Recipes')}
  ${tab('groceries.html', 'Groceries<span data-count></span>')}
</nav>
${body}
  </main>
  <footer>
${FOOTER}
<p>Made with AI. <a href="https://github.com/amoraide/recipes" target="_blank" rel="noopener">See the source</a>.</p>
  </footer>
</body>
</html>
`;
}

// Invisible until the script runs, so nobody sees a button that does nothing.
const pick = (id, title) =>
  `<button type="button" class="button" data-pick="${safe(id)}" data-title="${safe(title)}" hidden>Add to list</button>`;

const stars = (count) => '★'.repeat(count) + (count % 1 ? '½' : '') + '☆'.repeat(5 - count);

const rating = (review) =>
  review ? `<span class="rating" role="img" aria-label="${review.rating} out of 5">${stars(review.rating)}</span>` : '';

const notes = (review) => (review?.notes ? `<p class="review">${safe(review.notes)}</p>` : '');

const ingredient = (one) => `<li><span class="muted">${safe(amountText(one))}</span><span>${safe(one.item)}</span></li>`;

export function indexPage(recipes) {
  const items = recipes.map((recipe) => {
    const [original, ...others] = versions(recipe);
    const variations = others.map(
      (version, at) =>
        `<li class="row"><span><a href="${version.url}">${safe(recipe.variations[at].title)}</a> ${rating(recipe.variations[at].review)}</span>${pick(version.id, version.title)}</li>`,
    );
    return `<li class="recipe">
      <div class="row"><h2 class="name"><a href="${original.url}">${safe(recipe.title)}</a></h2>${pick(original.id, original.title)}</div>
      ${rating(recipe.review)}
      ${variations.length ? `<ul>${variations.join('')}</ul>` : ''}
    </li>`;
  });
  return page({
    file: 'index.html',
    title: 'Recipes',
    description: 'Recipes I have cooked, what I changed and how it turned out.',
    current: 'index.html',
    body: `<h1>Recipes</h1>
<p class="intro">What I cooked, what I changed, and how it turned out.</p>
<ul class="list">${items.join('\n')}</ul>`,
  });
}

function variationSection(variation, version, original) {
  const before = (item) => original.find((one) => one.item.toLowerCase() === item.toLowerCase());
  const changes = (variation.changed ?? []).map((one) => {
    const old = before(one.item);
    const was = old ? ` <span class="muted">(was ${safe(amountText(old) || 'to taste')})</span>` : '';
    return `<li><span class="muted">${old ? 'Changed' : 'Added'}</span><span>${safe(`${amountText(one)} ${one.item}`.trim())}${was}</span></li>`;
  });
  const gone = (variation.leftOut ?? []).map((item) => `<li><span class="muted">Left out</span><span>${safe(item)}</span></li>`);
  return `<article class="variation" id="${slug(variation.title)}">
  <div class="row"><h3>${safe(variation.title)}</h3>${rating(variation.review)}</div>
  ${notes(variation.review)}
  <ul class="changes">${[...changes, ...gone].join('')}</ul>
  ${variation.method ? `<p class="meta">${safe(variation.method)}</p>` : ''}
  <p class="pick">${pick(version.id, version.title)}</p>
</article>`;
}

export function recipePage(recipe) {
  const [original, ...others] = versions(recipe);
  const meta = [recipe.servings && `Serves ${recipe.servings}`, recipe.minutes && `${recipe.minutes} minutes`].filter(Boolean);
  const variations = (recipe.variations ?? []).map((one, at) => variationSection(one, others[at], recipe.ingredients));
  return page({
    file: original.url,
    title: recipe.title,
    description: recipe.summary ?? recipe.title,
    body: `<h1>${safe(recipe.title)}</h1>
${recipe.summary ? `<p class="intro">${safe(recipe.summary)}</p>` : ''}
${meta.length ? `<p class="muted meta">${safe(meta.join(' · '))}</p>` : ''}
${recipe.photo ? `<img class="photo" src="${safe(recipe.photo)}" alt="${safe(recipe.title)}">` : ''}
<p class="pick">${pick(original.id, original.title)}</p>
<div class="cook">
  <section><h2>Ingredients</h2><ul class="ingredients">${recipe.ingredients.map(ingredient).join('')}</ul></section>
  <section><h2>Method</h2><ol class="steps">${recipe.steps.map((step) => `<li><span>${safe(step)}</span></li>`).join('')}</ol></section>
</div>
<p class="muted safety">${SAFETY}</p>
${recipe.review ? `<section><div class="row"><h2>My review</h2>${rating(recipe.review)}</div>${notes(recipe.review)}</section>` : ''}
${variations.length ? `<section><h2>Variations I tried</h2>${variations.join('\n')}</section>` : ''}`,
  });
}

export function groceriesPage() {
  return page({
    file: 'groceries.html',
    title: 'Groceries',
    description: 'One grocery list for the recipes you picked.',
    current: 'groceries.html',
    body: `<h1>Groceries</h1>
<div id="groceries"><noscript>The grocery list needs JavaScript.</noscript></div>
<p role="status" class="unseen"></p>`,
  });
}

/** Served for any address that does not exist, however deep, so every link starts at the top. */
export function notFoundPage() {
  const root = new URL(SITE).pathname;
  return page({
    title: 'Page not found',
    description: 'There is no page at this address.',
    root,
    body: `<h1>Page not found</h1>
<p class="intro"><a href="${root}">See the recipe list</a></p>`,
  });
}
