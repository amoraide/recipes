// The gap in the footer must stop publishing, and nothing else.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { parse } from 'yaml';

const repo = path.resolve(import.meta.dirname, '..');
const check = (...args) =>
  spawnSync(process.execPath, [path.join(repo, 'tools/check-publish.mjs'), ...args], { encoding: 'utf8' });

test('a footer with a gap cannot be published, and a filled one can', async (t) => {
  const folder = await mkdtemp(path.join(tmpdir(), 'publish-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const footer = path.join(folder, 'footer.html');
  await writeFile(footer, '<p>Write to <strong>[SUPPORT ADDRESS NOT FILLED IN]</strong>.</p>');
  const stopped = check(footer);
  assert.equal(stopped.status, 1);
  assert.match(stopped.stderr, /support address/);
  await writeFile(footer, '<p>Write to <a href="#">someone</a>.</p>');
  assert.equal(check(footer).status, 0);
  assert.notEqual(check(path.join(folder, 'missing.html')).status, 0);
});

test('publishing checks the footer before deploying, and checking does not', async () => {
  const { jobs } = parse(await readFile(path.join(repo, '.github/workflows/pages.yml'), 'utf8'));
  const steps = jobs.publish.steps;
  const at = (found) => steps.findIndex(found);
  const gate = at((step) => step.run === 'node tools/check-publish.mjs');
  assert.ok(gate >= 0, 'the publish job does not check the footer');
  assert.ok(at((step) => step.uses?.startsWith('actions/checkout@')) < gate);
  assert.ok(gate < at((step) => step.uses?.startsWith('actions/deploy-pages@')));
  assert.equal(steps[gate].if, undefined);
  assert.equal(steps[gate]['continue-on-error'], undefined);
  assert.ok(!JSON.stringify(jobs.check).includes('check-publish'));
});
