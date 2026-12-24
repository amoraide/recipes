// Opens the built site in Chrome, at the address it would have on GitHub Pages.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

export const origin = 'https://recipes.amoraide.dev/';
const TYPES = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

const SIGN_IN = 'https://auth.amoraide.dev';
export const someone = { signedIn: true, id: 'u1', username: 'sam', role: 'user' };

// Sign-in, as the site sees it. `me` is who is signed in, or 'down' for a failing service.
async function signIn(route, account) {
  const { pathname } = new URL(route.request().url());
  account.requests?.push(`${route.request().method()} ${pathname}`);
  const headers = { 'access-control-allow-origin': new URL(origin).origin, 'access-control-allow-credentials': 'true' };
  if (account.me === 'down') return route.abort();
  if (pathname === '/me') return route.fulfill({ headers, json: account.me ?? { signedIn: false } });
  if (pathname === '/sign-out' && route.request().method() === 'POST') {
    account.me = { signedIn: false };
    return route.fulfill({ status: 204, headers });
  }
  return route.fulfill({ status: 404, headers });
}

/**
 * Answers every request: the site from a folder, as GitHub Pages would, and sign-in from `account`. Anything else is
 * refused, so nothing reaches the internet.
 */
export async function serve(context, folder, account = {}) {
  context.setDefaultTimeout(5000);
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === SIGN_IN) return signIn(route, account);
    if (url.origin !== new URL(origin).origin) return route.abort();
    const { pathname } = url;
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
