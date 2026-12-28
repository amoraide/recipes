// The bar and footer come from my website when it answers, and from the page itself when it does not.
import assert from 'node:assert/strict';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { build } from '../src/build.mjs';
import { BAR, openChrome, openWebKit, origin, serve, someone } from './browser.mjs';

const LIFE = 'https://amoraide.dev/life-in-the-uk/';
const NEW = 'https://amoraide.dev/something-new/';
const sizes = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } };

const engines = {};
let folder;
let current;

before(async () => {
  current = await readFile(path.join(import.meta.dirname, 'shared/bar.js'), 'utf8');
  folder = await mkdtemp(path.join(tmpdir(), 'shared-bar-'));
  await build(path.join(folder, 'site'), path.join(import.meta.dirname, 'sample'));
  engines.Chrome = await openChrome();
  engines.WebKit = await openWebKit();
});

after(async () => {
  await Promise.all(Object.values(engines).map((browser) => browser?.close()));
  await rm(folder, { recursive: true, force: true });
});

/** The shared script with other links in it, as after a later change. */
function changed(change) {
  let count = 0;
  const script = current.replace(/^( *const (?:NAV|FOOTER) = )(".*");$/gm, (_, start, html) => {
    count++;
    return `${start}${JSON.stringify(change(JSON.parse(html)))};`;
  });
  assert.equal(count, 2, 'the shared script has no NAV and FOOTER to change');
  return script;
}

const lifeItem = `<li><a href="${LIFE}">Open Life in the UK</a></li>`;
const withLink = (to, name = 'Something new') =>
  changed((html) => html.replace(lifeItem, `$&<li><a href="${to}">${name}</a></li>`));

/** Runs a check in each browser, on a phone and a desktop. */
function everywhere(name, check) {
  for (const engine of ['Chrome', 'WebKit']) {
    for (const [size, viewport] of Object.entries(sizes)) {
      test(`${name} (${engine}, ${size})`, async (t) => {
        if (!engines[engine]) return t.skip(`${engine} is not installed: npx playwright install webkit`);
        const open = async (account, site = 'site') => {
          const context = await engines[engine].newContext({ viewport, hasTouch: engine === 'WebKit' });
          t.after(() => context.close());
          await serve(context, path.join(folder, site), account);
          const tab = await context.newPage();
          tab.crashes = [];
          tab.asked = [];
          tab.on('pageerror', (error) => tab.crashes.push(error.message));
          tab.on('request', (request) => tab.asked.push(request.url()));
          return tab;
        };
        await check({ open, tabKey: engine === 'WebKit' ? 'Alt+Tab' : 'Tab' });
      });
    }
  }
}

const main = (tab) => tab.locator('header > nav[aria-label="Main"]');
const footer = (tab) => tab.locator('footer > nav[aria-label="Footer"]');
// Marks the bar that came with the page, so that a swap can be noticed.
const mark = (tab) => main(tab).evaluate((bar) => bar.setAttribute('data-built-in', ''));
const isBuiltIn = (tab) => main(tab).evaluate((bar) => bar.hasAttribute('data-built-in'));
const links = (part) => part.locator('a').evaluateAll((all) => all.map((one) => one.href));

// Playwright's mouse clicks can land in the wrong place in WebKit, even on an empty page. Taps do not.
const press = (tab, target) => (tab.context().browser().browserType().name() === 'webkit' ? target.tap() : target.click());

/** The page's own bar is there and the page works. */
async function works(tab) {
  assert.equal(await main(tab).count(), 1);
  assert.equal(await footer(tab).count(), 1);
  assert.ok((await links(main(tab))).includes(LIFE));
  assert.ok((await links(footer(tab))).includes(LIFE));
  await press(tab, tab.getByRole('button', { name: 'Projects' }));
  await main(tab).getByRole('link', { name: 'Open Life in the UK' }).waitFor();
  await tab.keyboard.press('Escape');
  await press(tab, tab.locator('[data-pick="tacos"]'));
  await tab.getByRole('link', { name: 'Groceries (1)' }).waitFor();
}

test('only the one shared script is allowed in, and no script is written into a page', async () => {
  for (const file of (await readdir(path.join(folder, 'site'))).filter((name) => name.endsWith('.html'))) {
    const html = await readFile(path.join(folder, 'site', file), 'utf8');
    const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
    assert.equal(
      policy,
      `default-src 'none'; script-src 'self' ${BAR}; style-src 'self'; img-src 'self'; connect-src 'self' https://auth.amoraide.dev; base-uri 'none'; form-action 'none'`,
      file,
    );
    for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>(.*?)<\/script>/gs)) {
      assert.match(attributes, / src="/, file);
      assert.equal(body, '', file);
    }
    assert.ok(!html.includes(BAR.replace('https:', 'src="https:')), `${file} asks for it before the page has loaded`);
  }
});

everywhere('the same bar is left alone', async ({ open }) => {
  // The last line shows that the script ran to its end.
  const tab = await open({ bar: `${current}\ndocument.documentElement.dataset.ran = '';` });
  await tab.goto(origin);
  await mark(tab);
  await tab.locator('html[data-ran]').waitFor();
  assert.equal(await isBuiltIn(tab), true);
  await works(tab);
  assert.deepEqual(tab.crashes, []);
});

everywhere('a newer bar and footer replace the old ones on every kind of page', async ({ open }) => {
  const tab = await open({ bar: withLink(NEW), me: someone });
  for (const [file, here] of [
    ['', 'page'],
    ['chili.html', 'true'],
    ['groceries.html', 'true'],
    ['no/such/page', 'true'],
  ]) {
    await tab.goto(origin + file);
    await main(tab).locator(`a[href="${NEW}"]`).waitFor({ state: 'attached' });
    await footer(tab).locator(`a[href="${NEW}"]`).waitFor();
    assert.equal(await main(tab).count(), 1, file);
    assert.equal(await footer(tab).count(), 1, file);
    assert.equal(await tab.getByText('Found a problem?').count(), 1, file);
    assert.equal(await tab.getByText('Made with AI').count(), 1, file);
    assert.equal(await main(tab).locator(`a[href="${origin}"]`).getAttribute('aria-current'), here, file);
    assert.equal(await main(tab).getByRole('button', { name: 'Projects' }).getAttribute('aria-current'), 'true', file);
    await tab.getByRole('button', { name: 'Account: sam' }).waitFor();
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, file);
  }
  await tab.goto(origin);
  await main(tab).locator(`a[href="${NEW}"]`).waitFor({ state: 'attached' });
  await works(tab);
  assert.deepEqual(tab.crashes, []);
});

everywhere('a missing script changes nothing', async ({ open }) => {
  const tab = await open({ bar: 'missing' });
  const answer = tab.waitForResponse(BAR);
  await tab.goto(origin);
  await mark(tab);
  assert.equal((await answer).status(), 404);
  await works(tab);
  assert.equal(await isBuiltIn(tab), true);
  assert.deepEqual(tab.crashes, []);
});

everywhere('a script that never answers holds nothing up', async ({ open }) => {
  const tab = await open({ bar: 'hanging' });
  const asked = tab.waitForRequest(BAR);
  // Waits for the page's load event, which must not wait for the script.
  await tab.goto(origin, { waitUntil: 'load' });
  await asked;
  await mark(tab);
  await works(tab);
  assert.equal(await isBuiltIn(tab), true);
  await tab.goto(`${origin}chili.html`, { waitUntil: 'load' });
  await tab.getByRole('heading', { name: 'Chili', exact: true }).waitFor();
});

everywhere('a broken script changes nothing', async ({ open }) => {
  const tab = await open({ bar: current.slice(0, current.length / 2) });
  const crash = tab.waitForEvent('pageerror');
  await tab.goto(origin);
  await mark(tab);
  assert.match((await crash).name, /SyntaxError/);
  await works(tab);
  assert.equal(await isBuiltIn(tab), true);
});

everywhere('an older page gets the links of a newer bar', async ({ open }) => {
  // The page as built before the link to Life in the UK was added.
  const old = path.join(folder, 'old');
  await cp(path.join(folder, 'site'), old, { recursive: true });
  const html = await readFile(path.join(old, 'index.html'), 'utf8');
  const section = /\s*(?:<div>\s*)?<p id="(?:menu|footer)-life-in-the-uk">.*?<\/ul>(?:\s*<\/div>(?=\s*<div>))?/gs;
  const before = html.replace(section, '');
  assert.ok(!before.includes(LIFE));
  await writeFile(path.join(old, 'index.html'), before);

  const tab = await open({ bar: current }, 'old');
  await tab.goto(origin);
  await main(tab).locator(`a[href="${LIFE}"]`).waitFor({ state: 'attached' });
  await works(tab);
  assert.deepEqual(tab.crashes, []);
});

everywhere('a bar in use is only replaced afterwards, and works by keyboard', async ({ open, tabKey }) => {
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  const tab = await open({ bar: held });
  await tab.goto(origin);
  await mark(tab);
  const focused = () => tab.evaluate(() => document.activeElement.textContent.trim());
  const tabTo = async (name) => {
    for (let tries = 0; tries < 25; tries++) {
      await tab.keyboard.press(tabKey);
      if ((await focused()) === name) return;
    }
    assert.fail(`the Tab key never reached ${name}`);
  };
  await tabTo('Projects');
  await tab.keyboard.press('Enter');
  await main(tab).locator('.menu:popover-open').waitFor();

  const arrived = tab.waitForResponse(BAR);
  release(withLink(NEW));
  await arrived;
  await tab.waitForTimeout(1500); // Longer than the time between two tries.
  assert.equal(await isBuiltIn(tab), true, 'replaced while its menu was open');
  await tabTo('Open Life in the UK');
  await tab.keyboard.press('Escape');
  assert.equal(await main(tab).locator('.menu:popover-open').count(), 0);
  assert.equal(await focused(), 'Projects', 'closing the menu returns to its button');

  // Past the bar, it is replaced, and the new one works by keyboard too.
  await tab.locator('[data-pick="tacos"]').focus();
  await main(tab).locator(`a[href="${NEW}"]`).waitFor({ state: 'attached' });
  assert.equal(await focused(), 'Add to list', 'the swap moved the focus');
  await main(tab).locator('.name').focus();
  await tabTo('Projects');
  await tab.keyboard.press('Enter');
  await tabTo('Open Life in the UK');
  const left = tab.waitForRequest(LIFE);
  await tab.keyboard.press('Enter');
  await left;
});

// bar.js is code from my website, so this is a second line of defense: the page's own policy.
everywhere('links with code in them do not run', async ({ open }) => {
  const bare = path.join(folder, 'bare');
  await cp(path.join(folder, 'site'), bare, { recursive: true });
  const html = await readFile(path.join(bare, 'index.html'), 'utf8');
  await writeFile(path.join(bare, 'index.html'), html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, ''));

  // What the page logs after a press on such a link. Asking the page itself can wait for a refused address forever.
  const follow = async (to, site) => {
    const tab = await open({ bar: withLink(to, 'Hostile') }, site);
    const logged = [];
    tab.on('console', (message) => logged.push(message.text()));
    await tab.goto(origin);
    const link = footer(tab).getByRole('link', { name: 'Hostile', exact: true });
    await link.evaluate((one) => one.addEventListener('click', () => console.log('pressed')));
    await press(tab, link);
    await tab.waitForTimeout(500);
    assert.ok(logged.includes('pressed'), 'the press missed the link');
    return { ran: logged.includes('ran'), url: tab.url() };
  };
  const code = "javascript:void console.log('ran')";
  assert.equal((await follow(code, 'bare')).ran, true, 'without the policy it should run, or this test shows nothing');
  assert.deepEqual(await follow(code), { ran: false, url: origin });
  const data = "data:text/html,&lt;script&gt;console.log('ran')&lt;/script&gt;";
  assert.deepEqual(await follow(data), { ran: false, url: origin });
});

everywhere('links.json is never asked for, and the policy refuses it', async ({ open }) => {
  const tab = await open({
    bar: `${current}\nfetch('https://amoraide.dev/shared/links.json').catch(() => (document.title = 'refused'));`,
  });
  const links = 'https://amoraide.dev/shared/links.json';
  await tab.goto(origin);
  await tab.waitForFunction(() => document.title === 'refused');
  assert.ok(!tab.asked.includes(links), 'the browser let it out');
  const plain = await open({ bar: current });
  await plain.goto(origin);
  await plain.waitForLoadState('networkidle');
  assert.ok(plain.asked.includes(BAR));
  assert.ok(!plain.asked.includes(links));
});
