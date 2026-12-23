// Writes the HTML pages. Every value from a recipe file goes through `safe`.
import { amountText } from './client/groceries.mjs';
import { slug, versions } from './recipe.mjs';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const safe = (value) => String(value).replace(/[&<>"']/g, (one) => ENTITIES[one]);

const POLICY =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'";

function page({ title, description, current, body }) {
  const link = (file, name) => `<a href="${file}"${file === current ? ' aria-current="page"' : ''}>${name}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${POLICY}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${safe(title)}</title>
  <meta name="description" content="${safe(description)}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="design-system.css">
  <link rel="stylesheet" href="recipes.css">
  <script src="theme.js"></script>
  <script type="module" src="app.js"></script>
</head>
<body>
  <header>
    <nav aria-label="Main">
      ${link('index.html', 'Recipes')}
      ${link('groceries.html', 'Groceries<span data-count></span>')}
    </nav>
  </header>
  <main>
${body}
  </main>
</body>
</html>
`;
}

// Hidden until the script runs, so nobody sees a button that does nothing.
const pick = (id, title) =>
  `<button type="button" class="button" data-pick="${safe(id)}" data-title="${safe(title)}" hidden></button>`;

const rating = (review) =>
  review
    ? `<span class="rating" role="img" aria-label="${review.rating} out of 5">${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</span>`
    : '';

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
${recipe.review ? `<section><div class="row"><h2>My review</h2>${rating(recipe.review)}</div>${notes(recipe.review)}</section>` : ''}
${variations.length ? `<section><h2>Variations I tried</h2>${variations.join('\n')}</section>` : ''}`,
  });
}

export function groceriesPage() {
  return page({
    title: 'Groceries',
    description: 'One grocery list for the recipes you picked.',
    current: 'groceries.html',
    body: `<h1>Groceries</h1>
<div id="groceries"><noscript>The grocery list needs JavaScript.</noscript></div>`,
  });
}
