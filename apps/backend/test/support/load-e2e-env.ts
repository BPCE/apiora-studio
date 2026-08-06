import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { config } from 'dotenv';

const t = join(__dirname, '.env.test');
const g = join(__dirname, '.env.e2e.generated');

if (!existsSync(t)) throw new Error(`Missing ${t}`);
if (!existsSync(g)) throw new Error(`Missing ${g} (run pnpm test:e2e)`);
config({ path: t, override: true, quiet: true });
config({ path: g, override: true, quiet: true });
