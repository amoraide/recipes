// Takes phone screenshots of the main pages. Usage: npm run screenshots -- <output folder>
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { build } from '../src/build.mjs';
import { openSite, origin } from '../test/browser.mjs';

const target = process.argv[2];
if (!target) throw new Error('Usage: npm run screenshots -- <output folder>');
await mkdir(target, { recursive: true });
const folder = path.resolve(import.meta.dirname, '../_site');
await build(folder, path.resolve(import.meta.dirname, '../test/sample'));
const { browser, context } = await openSite(folder, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await context.newPage();
const shoot = (name) => page.screenshot({ path: path.join(target, `${name}.png`), fullPage: true });

await page.goto(origin);
await page.click('[data-pick="chili--less-salt-plus-chipotle"]');
await page.click('[data-pick="tacos"]');
await shoot('recipes');
await page.goto(`${origin}chili.html`);
await shoot('chili');
await page.goto(`${origin}groceries.html`);
await page.getByLabel('Onions').check();
await shoot('groceries');
await page.emulateMedia({ colorScheme: 'dark' });
await shoot('groceries-dark');
await browser.close();
