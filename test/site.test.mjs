// Uses the site as a visitor would, on a phone-sized screen.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { build } from '../src/build.mjs';
import { openSite, origin, serve, someone } from './browser.mjs';

// Fixed recipes, so that editing or deleting real ones never breaks these tests.
const sample = path.join(import.meta.dirname, 'sample');

let folder;
let site;
let page;
const errors = [];

before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'recipes-'));
  await build(path.join(folder, 'site'), sample);
  site = await openSite(path.join(folder, 'site'), { viewport: { width: 390, height: 844 }, bypassCSP: false });
  page = await site.context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
});

after(async () => {
  await site?.browser.close();
  await rm(folder, { recursive: true, force: true });
});

test('picking two recipes gives one combined list that survives a reload', async () => {
  await page.goto(origin);
  await page.click('[data-pick="chili--less-salt-plus-chipotle"]');
  await page.click('[data-pick="tacos"]');
  await page.getByRole('link', { name: 'Groceries (2)' }).click();
  const rows = page.locator('.tick');
  await rows.first().waitFor();
  const read = async () => (await rows.allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
  const list = await read();
  assert.ok(list.includes('Beef mince 750 g'), list.join(', '));
  assert.ok(list.includes('Onions 3'));
  assert.ok(list.includes('Ground cumin 1 tbsp'));
  assert.ok(list.includes('Salt 1 tsp'), 'the variation amount is used, not the original');
  assert.ok(!list.some((text) => text.startsWith('Chili powder')), 'left out by the variation');

  await page.getByLabel('Onions').check();
  await page.reload();
  await rows.first().waitFor();
  assert.ok(await page.getByLabel('Onions').isChecked());
  await page.getByRole('button', { name: 'Remove Tacos' }).click();
  assert.ok((await read()).includes('Beef mince 500 g'));
  await page.getByRole('button', { name: 'Start a new list' }).click();
  await page.getByText('Nothing picked yet').waitFor();
});

test('every page is accessible in light and dark, fits a phone and logs no errors', async () => {
  await page.goto(origin);
  await page.click('[data-pick="tacos"]');
  await page.goto(`${origin}groceries.html`);
  await page.getByLabel('Onion').check();
  for (const file of ['index.html', 'chili.html', 'tacos.html', 'groceries.html', '404.html']) {
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme });
      await page.goto(origin + file);
      if (file === 'groceries.html') await page.locator('.tick').first().waitFor();
      await page.evaluate(axe.source);
      const { violations } = await page.evaluate(() => globalThis.axe.run());
      assert.deepEqual(
        violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`),
        [],
        `${file} in ${colorScheme}`,
      );
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(wide, false, `${file} scrolls sideways`);
    }
  }
  assert.deepEqual(errors, []);
});

test('the open tab is marked by a line that stands out, in every color', async (t) => {
  for (const colorScheme of ['light', 'dark']) {
    for (const color of ['teal', 'magenta', 'orange']) {
      const tab = await visit(t, { colorScheme });
      await choose(tab, `color.${color}`);
      await tab.goto(origin);
      const contrast = await tab.locator('.tabs [aria-current]').evaluate((open) => {
        const light = (text) => {
          const [r, g, b] = text
            .match(/[\d.]+/g)
            .map((one) => (one / 255 <= 0.04045 ? one / 3294.6 : ((one / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
        };
        const { boxShadow, backgroundColor } = getComputedStyle(open);
        // The first shadow is the line.
        const [line, paper] = [light(boxShadow.match(/rgb\([^)]*\)/)[0]), light(backgroundColor)];
        return Math.max(line, paper) / Math.min(line, paper);
      });
      assert.ok(contrast >= 3, `${color} in ${colorScheme}: ${contrast.toFixed(2)}`);
    }
  }
});

test('every recipe says to check for allergens, cook meat through and keep it cold', async (t) => {
  const tab = await visit(t);
  for (const file of ['chili.html', 'tacos.html']) {
    await tab.goto(origin + file);
    const line = await tab.locator('.safety').innerText();
    for (const part of ['allergens', '70°C for 2 minutes', 'fridge']) assert.ok(line.includes(part), `${file}: ${part}`);
  }
});

// A tab with nothing stored, so that each test stands on its own.
async function visit(t, options = {}, setup, account) {
  const context = await site.browser.newContext({ viewport: { width: 390, height: 844 }, ...options });
  t.after(() => context.close());
  await serve(context, path.join(folder, 'site'), account);
  if (setup) await context.addInitScript(setup);
  return context.newPage();
}

const groceries = `${origin}groceries.html`;

const choose = (tab, value) =>
  tab.context().addCookies([{ name: 'settings', value, domain: '.amoraide.dev', path: '/', secure: true }]);

test('the recipes are always checked with the server, so a new pick is not forgotten', async (t) => {
  const tab = await visit(t, {}, () => {
    const real = window.fetch;
    window.fetch = (url, options) => {
      if (String(url).endsWith('recipes.json')) window.cacheModes = [...(window.cacheModes ?? []), options?.cache ?? 'default'];
      return real(url, options);
    };
  });
  await tab.goto(groceries);
  await tab.getByText('Nothing picked yet').waitFor();
  assert.deepEqual(await tab.evaluate(() => window.cacheModes), ['no-cache']);
});

test('styles and scripts are asked for by a version taken from their content', async () => {
  const built = path.join(folder, 'site');
  const hash = async (name) =>
    createHash('sha256')
      .update(await readFile(path.join(built, name)))
      .digest('hex')
      .slice(0, 8);
  for (const file of (await readdir(built)).filter((name) => name.endsWith('.html'))) {
    const html = await readFile(path.join(built, file), 'utf8');
    for (const name of ['design-system.css', 'recipes.css', 'theme.js', 'account.js', 'shared-bar.js', 'app.js'])
      assert.match(html, new RegExp(`(href|src)="/?${name}\\?v=${await hash(name)}"`), `${file}: ${name}`);
  }
  const script = await readFile(path.join(built, 'app.js'), 'utf8');
  for (const name of ['groceries.mjs', 'lively.mjs']) assert.ok(script.includes(`from './${name}?v=${await hash(name)}'`), name);
});

test('a tick goes when the amount changes or the item leaves the list', async (t) => {
  const tab = await visit(t);
  await tab.goto(origin);
  await tab.click('[data-pick="tacos"]');
  await tab.evaluate(() => localStorage.setItem('recipes.ticked', '["lime"]'));
  await tab.goto(groceries);
  await tab.getByLabel('Lime').waitFor();
  assert.equal(await tab.getByLabel('Lime').isChecked(), false, 'a tick in the old form is dropped');
  await tab.getByLabel('Lime').check();
  await tab.getByLabel('Beef mince').check();

  await tab.goto(origin);
  await tab.click('[data-pick="chili"]');
  await tab.goto(groceries);
  await tab.getByLabel('Lime').waitFor();
  assert.equal(await tab.getByLabel('Beef mince').isChecked(), false, 'more is needed now');
  assert.ok(await tab.getByLabel('Lime').isChecked());

  await tab.getByRole('button', { name: 'Remove Tacos' }).click();
  await tab.goto(origin);
  await tab.click('[data-pick="tacos"]');
  await tab.goto(groceries);
  await tab.getByLabel('Lime').waitFor();
  assert.equal(await tab.getByLabel('Lime').isChecked(), false, 'removing the recipe removed the tick');
});

test('pages redraw when another tab changes the picks, or Back restores them', async (t) => {
  const tab = await visit(t);
  const other = await tab.context().newPage();
  await tab.goto(groceries);
  await tab.getByText('Nothing picked yet').waitFor();
  await other.goto(origin);
  await other.click('[data-pick="tacos"]');
  await tab.getByRole('button', { name: 'Remove Tacos' }).waitFor();
  await tab.getByRole('link', { name: 'Groceries (1)' }).waitFor();

  // Playwright's routing turns the back/forward cache off, so the event is sent by hand. A change
  // made by the same tab sends no storage event.
  await other.evaluate(() => {
    localStorage.setItem('recipes.picked', '["chili"]');
    dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  assert.equal(await other.locator('[data-pick="chili"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await other.locator('[data-pick="tacos"]').getAttribute('aria-pressed'), 'false');
  await tab.getByRole('button', { name: 'Remove Chili' }).waitFor();
});

test('a missing page at any depth still has its style and a way to the list', async (t) => {
  const tab = await visit(t);
  const failed = [];
  tab.on('response', (response) => response.status() >= 400 && failed.push(response.url()));
  const missing = `${origin}no/such/page`;
  await tab.goto(missing);
  await tab.getByRole('heading', { name: 'Page not found' }).waitFor();
  await tab.locator('[data-count]').waitFor({ state: 'attached' });
  assert.deepEqual(failed, [missing]);
  const addresses = await tab
    .locator('[href], [src]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('href') ?? one.getAttribute('src')));
  const footer = await readFile(path.join(import.meta.dirname, '../vendor/design-system/footer.html'), 'utf8');
  const mail = [...footer.matchAll(/href="([^"]+)"/g)].map(([, to]) => to).filter((to) => !to.startsWith('https://'));
  assert.equal(mail.length, 1, `the footer's mail link: ${mail}`);
  assert.deepEqual(
    addresses.filter((address) => !address.startsWith('/') && !address.startsWith('https://')),
    mail,
  );
  assert.equal(await tab.locator('meta[name="robots"]').getAttribute('content'), 'noindex');
  assert.equal(await tab.locator('link[rel="canonical"]').count(), 0);
  await tab.getByRole('link', { name: 'See the recipe list' }).click();
  await tab.getByRole('heading', { name: 'Recipes' }).waitFor();
});

test('a recipe cannot take the name of the missing page', async () => {
  const content = path.join(folder, 'reserved');
  await cp(sample, content, { recursive: true });
  await writeFile(path.join(content, 'x.json'), JSON.stringify({ title: '404', ingredients: [], steps: ['Wait.'] }));
  await assert.rejects(build(path.join(folder, 'unused'), content), /x\.json: the title "404" is already used/);
});

test('every page has the shared bar and says how to show it when shared', async () => {
  const sharedBar = await readFile(path.join(import.meta.dirname, '../vendor/design-system/nav.html'), 'utf8');
  for (const [file, address] of [
    ['index.html', origin],
    ['groceries.html', groceries],
    ['chili.html', `${origin}chili.html`],
    ['404.html', null],
  ]) {
    const html = await readFile(path.join(folder, 'site', file), 'utf8');
    // The bar is the shared one. Only the marks that say where you are may differ.
    const lines = (text) => text.split('\n').map((line) => line.trim());
    const bar = html.match(/<nav aria-label="Main">.*?<\/nav>/s)[0];
    const plain = bar.replaceAll(/ aria-current="[a-z]+"/g, '');
    assert.deepEqual(lines(plain), lines(sharedBar.slice(sharedBar.indexOf('<nav')).trim()), file);
    assert.ok(bar.includes('popovertarget="menu" aria-current="true"'), file);
    assert.ok(bar.includes(`<a href="${origin}" aria-current="${file === 'index.html' ? 'page' : 'true'}">`), file);
    assert.ok(html.includes('<a class="account" href="https://auth.amoraide.dev/">Sign in</a>'), file);
    if (!address) {
      assert.doesNotMatch(html, /og:|twitter:|canonical/);
      continue;
    }
    assert.ok(html.includes(`<link rel="canonical" href="${address}">`), file);
    assert.ok(html.includes(`<meta property="og:url" content="${address}">`), file);
    assert.ok(html.includes('<meta property="og:type" content="website">'), file);
    assert.match(html, /<meta property="og:title" content="[^"]+">/);
    assert.match(html, /<meta property="og:description" content="[^"]+">/);
    assert.ok(html.includes('<meta name="twitter:card" content="summary">'), file);
  }
});

test('the list does not move when the pick buttons appear or are used', async (t) => {
  const boxes = (tab) =>
    tab.locator('.recipe, [data-pick]').evaluateAll((all) => all.map((one) => JSON.stringify(one.getBoundingClientRect())));
  const plain = await visit(t, { javaScriptEnabled: false });
  await plain.goto(origin);
  const button = plain.locator('[data-pick="tacos"]');
  assert.equal(await button.isVisible(), false);
  assert.equal(
    await button.evaluate((one) => {
      one.focus();
      return document.activeElement === one;
    }),
    false,
  );
  const tab = await visit(t);
  await tab.goto(origin);
  await tab.locator('[data-pick="tacos"]').waitFor();
  const before = await boxes(tab);
  assert.deepEqual(await boxes(plain), before);
  await tab.click('[data-pick="tacos"]');
  assert.deepEqual(await boxes(tab), before);
});

test('rows and recipe links are big enough to tap', async (t) => {
  const tab = await visit(t);
  const rem = 16;
  const heights = (selector) => tab.locator(selector).evaluateAll((all) => all.map((one) => one.getBoundingClientRect().height));
  await tab.goto(origin);
  for (const height of await heights('.recipe .name a')) assert.ok(height >= 2.75 * rem, `title ${height}`);
  for (const height of await heights('.recipe li a')) assert.ok(height >= 2 * rem, `variation ${height}`);
  await tab.click('[data-pick="tacos"]');
  await tab.goto(groceries);
  await tab.locator('.tick').first().waitFor();
  const rows = await heights('.rows > li:has(.tick)');
  const labels = await heights('.tick');
  for (const [at, height] of labels.entries()) {
    assert.ok(height >= 2.75 * rem, `tick ${height}`);
    assert.ok(rows[at] - height <= 1, 'all of the row but its border is the label');
  }
});

test('after removing, focus moves on and the change is announced', async (t) => {
  const tab = await visit(t);
  await tab.goto(origin);
  for (const id of ['chili', 'chili--less-salt-plus-chipotle', 'tacos']) await tab.click(`[data-pick="${id}"]`);
  await tab.goto(groceries);
  const status = tab.getByRole('status');
  await status.waitFor({ state: 'attached' });
  const focused = () =>
    tab.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent);
  const remove = async (name) => {
    await tab.getByRole('button', { name, exact: true }).focus();
    await tab.keyboard.press('Enter');
  };

  await remove('Remove Chili: Less salt, plus chipotle');
  assert.equal(await focused(), 'Remove Tacos', 'the next one');
  assert.equal(await status.textContent(), 'Removed Chili: Less salt, plus chipotle.');
  await remove('Remove Tacos');
  assert.equal(await focused(), 'Remove Chili', 'else the one before');
  await remove('Remove Chili');
  assert.match(await focused(), /^Nothing picked yet/);
  assert.equal(await status.textContent(), 'Removed Chili.');

  await tab.goto(origin);
  await tab.click('[data-pick="tacos"]');
  await tab.goto(groceries);
  await tab.getByRole('button', { name: 'Start a new list' }).click();
  assert.match(await focused(), /^Nothing picked yet/);
  assert.equal(await status.textContent(), 'Started a new list.');
});

// Counts movements that a tap starts, other than the design system's own.
const countMoves = () => {
  window.moves = 0;
  const real = Element.prototype.animate;
  Element.prototype.animate = function (...how) {
    window.moves += 1;
    return real.apply(this, how);
  };
};

test('ticking counts down, throws crumbs that clean up, and says when all is done', async (t) => {
  const tab = await visit(t, {}, countMoves);
  await tab.goto(origin);
  await tab.click('[data-pick="tacos"]');
  assert.equal(await tab.evaluate(() => window.moves), 1, 'the number of recipes pops');
  await tab.goto(groceries);
  const boxes = tab.locator('.tick input');
  await boxes.first().waitFor();
  const total = await boxes.count();
  const left = tab.locator('.left');
  assert.equal(await left.textContent(), `${total} left`);

  await boxes.first().check();
  assert.equal(await left.textContent(), `${total - 1} left`);
  assert.ok((await tab.evaluate(() => window.moves)) > 2, 'nothing moves');
  const plate = await tab.evaluate(() => {
    const made = document.querySelector('.crumbs');
    return made && [getComputedStyle(made).pointerEvents, made.ariaHidden];
  });
  assert.deepEqual(plate, ['none', 'true'], 'crumbs take taps or are read out');
  await boxes.first().uncheck();
  assert.equal(await left.textContent(), `${total} left`);

  // Faster than the crumbs fall, so they must not take the taps.
  for (const box of await boxes.all()) await box.click();
  assert.equal(await left.textContent(), 'All done!');
  assert.match(await tab.getByRole('status').textContent(), /^All done!/);
  await tab.waitForFunction(() => !document.querySelector('.crumbs'));
  await tab.reload();
  await boxes.first().waitFor();
  assert.equal(await left.textContent(), 'All done!');
  assert.equal(await tab.evaluate(() => window.moves), 0, 'no party for an old list');
});

test('making a recipe more than once multiplies its amounts and servings', async (t) => {
  const tab = await visit(t);
  await tab.goto(origin);
  for (const id of ['chili', 'tacos']) await tab.click(`[data-pick="${id}"]`);
  await tab.goto(groceries);
  const row = tab.locator('.rows > .row', { hasText: 'Tacos' });
  const mince = tab.locator('.tick', { hasText: 'Beef mince' });
  const more = tab.getByRole('button', { name: 'Make more: Tacos' });
  const less = tab.getByRole('button', { name: 'Make less: Tacos' });
  await row.waitFor();
  assert.match(await row.innerText(), /2 servings/);
  assert.match(await mince.innerText(), /750 g/);
  assert.equal(await less.getAttribute('aria-disabled'), 'true', 'it cannot be made zero times');

  await more.focus();
  await tab.keyboard.press('Enter');
  assert.match(await row.innerText(), /4 servings/);
  assert.match(await mince.innerText(), /1 kg/, '500 g for chili and twice 250 g for tacos');
  assert.equal(await tab.evaluate(() => document.activeElement.ariaLabel), 'Make more: Tacos', 'focus is lost');
  assert.equal(await tab.getByRole('status').textContent(), 'Tacos: 2 times the recipe, 4 servings.');

  await tab.reload();
  await row.waitFor();
  assert.match(await row.innerText(), /2×/, 'the number is forgotten');
  await less.click();
  assert.match(await row.innerText(), /2 servings/);

  // Taking a recipe off the list forgets its number.
  await more.click();
  await tab.getByRole('button', { name: 'Remove Tacos' }).click();
  await tab.goto(origin);
  await tab.click('[data-pick="tacos"]');
  await tab.goto(groceries);
  await row.waitFor();
  assert.match(await row.innerText(), /1×/);
});

test('a broken or huge saved number counts as one', async (t) => {
  for (const saved of ['[["tacos",-3]]', '[["tacos",1e9]]', '[["tacos","2"]]', '["tacos"]', '{']) {
    const tab = await visit(
      t,
      {},
      `localStorage.setItem('recipes.picked', '["tacos"]'); localStorage.setItem('recipes.times', '${saved}')`,
    );
    await tab.goto(groceries);
    await tab.getByText('1×').waitFor();
    assert.match(await tab.locator('.tick', { hasText: 'Beef mince' }).innerText(), /250 g/);
  }
});

test('the count stays in sight below the bar, down a long list', async (t) => {
  for (const [width, height, size] of [
    [390, 500, 'normal'],
    [844, 390, 'normal'],
    [320, 500, 'extra-large'],
  ]) {
    const tab = await visit(t, { viewport: { width, height } });
    if (size !== 'normal') await choose(tab, `text-size.${size}`);
    await tab.goto(origin);
    assert.equal(await tab.evaluate(() => document.documentElement.dataset.textSize ?? 'normal'), size);
    for (const id of ['chili', 'tacos']) await tab.click(`[data-pick="${id}"]`);
    await tab.goto(groceries);
    await tab.locator('.tick').last().waitFor();
    await tab.evaluate(() => {
      const last = [...document.querySelectorAll('.tick')].at(-1);
      scrollBy({ top: last.getBoundingClientRect().bottom - innerHeight, behavior: 'instant' });
    });
    const [bar, count] = await tab.evaluate(() =>
      ['body > header', '.tally'].map((name) => {
        const { top, bottom } = document.querySelector(name).getBoundingClientRect();
        return { top, bottom };
      }),
    );
    const gap = count.top - Math.max(0, bar.bottom);
    assert.ok(Math.abs(gap) <= 2, `${gap}px between the bar and the count at ${width} by ${height}`);
  }
});

test('ticking moves nothing with less motion, but still counts', async (t) => {
  for (const [why, options, setting] of [
    ['the setting', {}, 'motion.less'],
    ['the device', { reducedMotion: 'reduce' }],
  ]) {
    const tab = await visit(t, options, countMoves);
    if (setting) await choose(tab, setting);
    await tab.goto(origin);
    await tab.click('[data-pick="tacos"]');
    await tab.goto(groceries);
    const boxes = tab.locator('.tick input');
    await boxes.first().check();
    assert.equal(await tab.locator('.left').textContent(), `${(await boxes.count()) - 1} left`);
    assert.equal(await tab.evaluate(() => window.moves + document.querySelectorAll('.crumbs').length), 0, `${why} is ignored`);
  }
});

test('a pick button says whether the recipe is on the list', async (t) => {
  const tab = await visit(t);
  await tab.goto(origin);
  const button = tab.locator('[data-pick="tacos"]');
  for (const [pressed, words] of [
    ['false', 'Add to list'],
    ['true', 'On the list'],
  ]) {
    assert.equal(await button.getAttribute('aria-pressed'), pressed);
    assert.equal(await button.getAttribute('aria-label'), `${words}: Tacos`);
    assert.equal(await button.innerText(), words);
    await button.click();
  }
});

test('the biggest text fits a small phone, with the settings open', async (t) => {
  const tab = await visit(
    t,
    { viewport: { width: 320, height: 640 } },
    `localStorage.setItem('recipes.picked', '["chili","tacos"]')`,
  );
  for (const file of ['', 'chili.html', 'groceries.html']) {
    await tab.goto(origin + file);
    if (file === 'groceries.html') await tab.locator('.controls').first().waitFor();
    await tab.getByRole('button', { name: 'Settings' }).click();
    await tab.getByRole('radio', { name: 'Extra large' }).check();
    assert.equal(await tab.evaluate(() => getComputedStyle(document.documentElement).fontSize), '20.8px');
    const extra = await tab.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(extra <= 0, `${file} is ${extra}px too wide`);
  }
});

test('recipes start teal, and a color chosen in the settings wins', async (t) => {
  const tab = await visit(t, { colorScheme: 'light' });
  const color = () => tab.evaluate(() => getComputedStyle(document.querySelector('.recipe a')).color);
  await tab.goto(origin);
  assert.equal(await color(), 'rgb(11, 92, 105)');
  await tab.getByRole('button', { name: 'Settings' }).click();
  await tab.getByRole('radio', { name: 'Magenta' }).check();
  assert.equal(await color(), 'rgb(163, 24, 111)');
  await tab.reload();
  assert.equal(await color(), 'rgb(163, 24, 111)');
  await tab.getByRole('button', { name: 'Settings' }).click();
  await tab.getByRole('radio', { name: 'Default' }).check();
  assert.equal(await color(), 'rgb(11, 92, 105)');
});

test('blocked storage is explained on the groceries page', async (t) => {
  const tab = await visit(t, {}, () => {
    Storage.prototype.getItem = () => {
      throw new DOMException('blocked', 'SecurityError');
    };
  });
  await tab.goto(groceries);
  await tab.getByText('Your browser is blocking storage, so picks cannot be kept.').waitFor();
  assert.equal(await tab.getByText('Nothing picked yet').count(), 0);
});

test('a broken recipe stops the build and names the file', async () => {
  const content = path.join(folder, 'broken');
  await mkdir(content);
  await writeFile(path.join(content, 'soup.json'), JSON.stringify({ title: 'Soup', ingredients: [], steps: [] }));
  await assert.rejects(build(path.join(folder, 'unused'), content), /soup\.json: steps/);
});

test('the copied design matches the core-design-system project', async (t) => {
  const repo = path.resolve(import.meta.dirname, '..');
  for (const file of ['design-system.css', 'theme.js', 'account.js', 'nav.html', 'footer.html']) {
    const source = await readFile(path.join(repo, '../core-design-system/dist', file), 'utf8').catch(() => null);
    if (source === null) return t.skip('core-design-system is not next to this project');
    assert.equal(await readFile(path.join(repo, 'vendor/design-system', file), 'utf8'), source, 'run npm run sync-design');
  }
  const bar = await readFile(path.join(repo, '../core-design-system/dist/shared/bar.js'), 'utf8').catch(() => null);
  if (bar === null) return t.skip('this version of core-design-system has no shared/bar.js');
  assert.equal(await readFile(path.join(repo, 'test/shared/bar.js'), 'utf8'), bar, 'run npm run sync-design');
});

const pageFiles = ['index.html', 'groceries.html', 'chili.html', '404.html'];

test('every page ends with the shared footer, then one line about how it was made', async () => {
  const shared = (await readFile(path.join(import.meta.dirname, '../vendor/design-system/footer.html'), 'utf8')).trim();
  const own =
    '<p>Made with AI. <a href="https://github.com/amoraide/recipes" target="_blank" rel="noopener">See the source</a>.</p>';
  for (const file of pageFiles) {
    const html = await readFile(path.join(folder, 'site', file), 'utf8');
    const footer = html.match(/<footer>\n(.*?)\n {2}<\/footer>/s)?.[1];
    assert.equal(footer, `${shared}\n${own}`, file);
    assert.equal(html.match(/Made with AI/g).length, 1, file);
    assert.match(html, /connect-src 'self' https:\/\/auth\.amoraide\.dev;/, file);
  }
  // It is part of the pages, not a page of its own.
  const published = await readdir(path.join(folder, 'site'));
  for (const part of ['nav.html', 'footer.html']) assert.ok(!published.includes(part), part);
});

const bar = (tab) => tab.locator('body > header');

test('signed out, or with sign-in down, the bar offers to sign in and return here', async (t) => {
  for (const me of [{ signedIn: false }, 'down']) {
    const account = { me, requests: [] };
    const tab = await visit(t, {}, undefined, account);
    const crashes = [];
    tab.on('pageerror', (error) => crashes.push(error.message));
    await tab.goto(`${origin}chili.html?x=1#salt`);
    const link = bar(tab).getByRole('link', { name: 'Sign in' });
    const back = encodeURIComponent(`${origin}chili.html`);
    await tab.waitForFunction(() => document.querySelector('header a.account').search);
    assert.equal(await link.getAttribute('href'), `https://auth.amoraide.dev/?return=${back}`);
    await tab.waitForLoadState('networkidle');
    assert.deepEqual(account.requests, ['GET /me']);
    assert.equal(
      await bar(tab)
        .getByRole('button', { name: /^Account/ })
        .count(),
      0,
    );
    assert.deepEqual(crashes, []);
    // The rest of the page works without sign-in.
    await tab.click('[data-pick="chili"]');
    await tab.getByRole('navigation', { name: 'Recipes' }).getByRole('link', { name: 'Groceries (1)' }).waitFor();
  }
});

test('signed in, the bar shows the name, and signing out brings the link back', async (t) => {
  const account = { me: someone, requests: [] };
  const tab = await visit(t, {}, undefined, account);
  for (const file of ['', 'chili.html', 'groceries.html', 'no/such/page']) {
    await tab.goto(origin + file);
    await bar(tab).getByRole('button', { name: 'Account: sam' }).waitFor();
  }
  await tab.goto(origin);
  await bar(tab).getByRole('button', { name: 'Account: sam' }).click();
  const panel = tab.getByRole('dialog', { name: 'Account' });
  assert.equal(await panel.getByRole('link', { name: 'Your account' }).count(), 1);
  assert.equal(await panel.getByRole('link', { name: 'Privacy policy' }).count(), 1);
  await panel.getByRole('button', { name: 'Sign out' }).click();
  await bar(tab).getByRole('link', { name: 'Sign in' }).waitFor();
  assert.ok(account.requests.includes('POST /sign-out'), account.requests.join(', '));
});

test('the bar stays one row on small phones, signed in or out', async (t) => {
  for (const me of [{ signedIn: false }, someone]) {
    for (const width of [320, 390]) {
      const tab = await visit(t, { viewport: { width, height: 700 } }, undefined, { me });
      await tab.goto(origin);
      if (me.signedIn) await bar(tab).locator('button.account').waitFor();
      const middles = await tab
        .locator('body > header nav > :is(a, button):visible, body > header > :is(.account, .theme)')
        .evaluateAll((all) => all.map((one) => Math.round(one.getBoundingClientRect().top + one.offsetHeight / 2)));
      assert.ok(Math.max(...middles) - Math.min(...middles) <= 2, `${width}px: ${middles}`);
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    }
  }
});

test('a printed recipe or grocery list has no header or footer', async (t) => {
  const tab = await visit(t, {}, undefined, { me: someone });
  await tab.goto(origin);
  await tab.click('[data-pick="tacos"]');
  for (const file of ['chili.html', 'groceries.html']) {
    await tab.goto(origin + file);
    await tab
      .locator(file === 'chili.html' ? '.cook' : '.tick')
      .first()
      .waitFor();
    const shown = () => Promise.all(['body > header', 'body > footer'].map((one) => tab.locator(one).isVisible()));
    assert.deepEqual(await shown(), [true, true], file);
    await tab.emulateMedia({ media: 'print' });
    assert.deepEqual(await shown(), [false, false], file);
    assert.equal(await tab.getByRole('heading', { level: 1 }).isVisible(), true);
    await tab.emulateMedia({ media: 'screen' });
  }
});

test('a chosen setting goes in the cookie that the other projects read', async (t) => {
  const tab = await visit(t);
  await tab.goto(origin);
  assert.deepEqual(await tab.context().cookies(), []);
  await tab.getByRole('button', { name: 'Settings' }).click();
  await tab.getByRole('radio', { name: 'Large', exact: true }).check();
  const [cookie] = await tab.context().cookies();
  assert.deepEqual(
    [cookie.name, cookie.value, cookie.domain, cookie.secure, cookie.sameSite],
    ['settings', 'text-size.large', '.amoraide.dev', true, 'Lax'],
  );
});

test('past the end of a long list, the count goes under the bar and not over it', async (t) => {
  const tab = await visit(t);
  await tab.goto(origin);
  for (const id of ['chili', 'tacos']) await tab.click(`[data-pick="${id}"]`);
  await tab.goto(groceries);
  await tab.locator('.tick').last().waitFor();
  const onTop = await tab.evaluate(() => {
    const last = [...document.querySelectorAll('.tick')].at(-1);
    scrollBy({ top: last.getBoundingClientRect().bottom - 40, behavior: 'instant' });
    const { left, width, top, bottom } = document.querySelector('.tally').getBoundingClientRect();
    const y = Math.max(top, 0) + 5;
    return { overlaps: bottom > y, isBar: document.elementFromPoint(left + width / 2, y).closest('header') !== null };
  });
  assert.deepEqual(onTop, { overlaps: true, isBar: true });
});

test('a saved list that names a removed recipe is tidied on any page', async (t) => {
  const tab = await visit(t);
  const broken = [];
  tab.on('pageerror', (error) => broken.push(error.message));
  await tab.goto(origin);
  const saved = () => tab.evaluate(() => JSON.parse(localStorage.getItem('recipes.picked')));
  const keep = (names) =>
    tab.evaluate((picked) => {
      localStorage.setItem('recipes.picked', JSON.stringify(picked));
      localStorage.setItem('recipes.times', '[["gone",3]]');
      localStorage.setItem('recipes.ticked', '["[\\"garlic\\",\\"10 cloves\\"]"]');
    }, names);

  for (const address of [origin, `${origin}chili.html`, `${origin}gone.html`, `${origin}no/such/page`]) {
    await keep(['tacos', 'gone', 'gone--with-more']);
    await tab.goto(address);
    await tab.getByRole('link', { name: 'Groceries (1)' }).waitFor();
    assert.deepEqual(await saved(), ['tacos'], address);
  }

  await keep(['gone']);
  await tab.goto(groceries);
  await tab.getByText('Nothing picked yet').waitFor();
  assert.deepEqual(await saved(), []);
  assert.deepEqual(broken, []);
});
