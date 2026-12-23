// Uses the site as a visitor would, on a phone-sized screen.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import axe from 'axe-core';
import { build } from '../src/build.mjs';
import { openSite, origin } from './browser.mjs';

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
  for (const file of ['index.html', 'chili.html', 'tacos.html', 'groceries.html']) {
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

test('a broken recipe stops the build and names the file', async () => {
  const content = path.join(folder, 'broken');
  await mkdir(content);
  await writeFile(path.join(content, 'soup.json'), JSON.stringify({ title: 'Soup', ingredients: [], steps: [] }));
  await assert.rejects(build(path.join(folder, 'unused'), content), /soup\.json: steps/);
});

test('the copied design matches the design-system project', async (t) => {
  const repo = path.resolve(import.meta.dirname, '..');
  for (const file of ['design-system.css', 'theme.js']) {
    const source = await readFile(path.join(repo, '../design-system/dist', file), 'utf8').catch(() => null);
    if (source === null) return t.skip('design-system is not next to this project');
    assert.equal(await readFile(path.join(repo, 'vendor/design-system', file), 'utf8'), source, 'run npm run sync-design');
  }
});
