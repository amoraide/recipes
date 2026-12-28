// Copies the shared look from the core-design-system project next to this one.
import { copyFile } from 'node:fs/promises';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const design = path.resolve(repo, '../core-design-system/dist');
for (const file of ['design-system.css', 'theme.js', 'account.js', 'nav.html', 'footer.html'])
  await copyFile(path.join(design, file), path.join(repo, 'vendor/design-system', file));
// Only for the tests: visitors get this one from my website.
await copyFile(path.join(design, 'shared/bar.js'), path.join(repo, 'test/shared/bar.js'));
