import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Apiora Needs rules (`x-apiora-needs`), shipped with this package. */
export const APIORA_NEEDS_RULESET_PATH = join(
  packageRoot,
  'rules',
  'apiora-needs-ruleset.yaml',
);
