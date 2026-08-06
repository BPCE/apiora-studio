import { join } from 'node:path';
import { cwd, env } from 'node:process';

import { ensureDefaultRulesetCache } from './src/ensure-default-ruleset-cache';
import { resetSpectralRunnerForTests } from './src/lint-openapi';
import { APIORA_NEEDS_RULESET_PATH } from './src/resolve-apiora-ruleset-path';
import { VITEST_RULESET_URL } from './vitest.ruleset-url';

await ensureDefaultRulesetCache({
  cacheDir: join(cwd(), '.rulesets-cache'),
  apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
  defaultRulesetUrl: env.DEFAULT_RULESET_URL ?? VITEST_RULESET_URL,
  defaultRulesetRepoUrl: env.DEFAULT_RULESET_REPO_URL,
  defaultRulesetRef: env.DEFAULT_RULESET_REF,
});
resetSpectralRunnerForTests();
