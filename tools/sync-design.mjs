// Copies the shared look from the design-system project next to this one.
import { cp } from 'node:fs/promises';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
await cp(path.resolve(repo, '../design-system/dist'), path.join(repo, 'vendor/design-system'), { recursive: true });
