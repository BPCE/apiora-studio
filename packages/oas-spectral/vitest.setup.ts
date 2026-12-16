import { fileURLToPath } from 'node:url';

import { setDefaultRulesetOverlayPath } from './src/default-ruleset-overlay';
import { resetSpectralRunnerForTests } from './src/lint-openapi';

// Tests use the pinned Business fixture, never a mutable Git cache or network clone.
setDefaultRulesetOverlayPath(
  fileURLToPath(
    new URL('./fixtures/business-bpce/ruleset.yaml', import.meta.url),
  ),
);
resetSpectralRunnerForTests();
