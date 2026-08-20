import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const frontendRoot = join(here, '..');
const repoRoot = join(frontendRoot, '..', '..');
const versionPath = join(repoRoot, 'version.txt');
/** Generated at start/build; gitignored so local bumps stay out of commits. */
const outPath = join(frontendRoot, 'public', 'version.json');

const version = readFileSync(versionPath, 'utf8').trim() || 'dev';
writeFileSync(outPath, `${JSON.stringify({ version }, null, 2)}\n`, 'utf8');
console.log(`Wrote ${outPath} (version=${version})`);
