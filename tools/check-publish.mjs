// The last check before publishing: stops while the footer still has a gap to fill in.
// It is not part of the tests, so that everything else can be built and checked meanwhile.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const footer = process.argv[2] ?? path.resolve(import.meta.dirname, '../vendor/design-system/footer.html');
if ((await readFile(footer, 'utf8')).includes('NOT FILLED IN')) {
  console.error(
    'Not published: the support address in the footer is not filled in. Fill it in in the core-design-system project.',
  );
  process.exitCode = 1;
}
