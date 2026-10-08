import { join } from 'node:path';
import { cwd, env } from 'node:process';

import { ensureDefaultRulesetCache } from './src/ensure-default-ruleset-cache';
import { resetSpectralRunnerForTests } from './src/lint-openapi';
import { APIORA_NEEDS_RULESET_PATH } from './src/resolve-apiora-ruleset-path';
import {
  VITEST_DEFAULT_ENTRY_FILE,
  VITEST_REQUIRED_ENTRY_FILES,
  VITEST_RULESET_REPO_URL,
} from './vitest.ruleset-repo';

await ensureDefaultRulesetCache({
  cacheDir: join(cwd(), '.rulesets-cache'),
  apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
  repoUrl: env.DEFAULT_RULESET_REPO_URL ?? VITEST_RULESET_REPO_URL,
  ref: env.DEFAULT_RULESET_REF ?? 'main',
  defaultEntryFile: VITEST_DEFAULT_ENTRY_FILE,
  requiredEntryFiles: VITEST_REQUIRED_ENTRY_FILES,
});
resetSpectralRunnerForTests();
