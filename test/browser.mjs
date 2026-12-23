// Opens the built site in Chrome, at the address it would have on GitHub Pages.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

export const origin = 'https://amoraide.github.io/recipes/';
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

/** Answers every request from a folder, as GitHub Pages would, so nothing reaches the internet. */
export async function serve(context, folder) {
  context.setDefaultTimeout(5000);
  await context.route('**/*', async (route) => {
    const { pathname } = new URL(route.request().url());
    const base = new URL(origin).pathname;
    const file = pathname.startsWith(base) ? pathname.slice(base.length) || 'index.html' : null;
    try {
      const body = await readFile(path.join(folder, file));
      await route.fulfill({ body, contentType: TYPES[path.extname(file)] ?? 'application/octet-stream' });
    } catch {
      const body = await readFile(path.join(folder, '404.html')).catch(() => 'Not found');
      await route.fulfill({ status: 404, body, contentType: 'text/html' });
    }
  });
}

export async function openSite(folder, options) {
  const browser = await chromium.launch({ channel: 'chrome' });
  const context = await browser.newContext(options);
  await serve(context, folder);
  return { browser, context };
}
