import { getDefaultRulesetOverlayPath } from './default-ruleset-overlay';
import type { RulesetRef } from './types';

export const getDefaultRulesetRef = (): RulesetRef => ({
  kind: 'file',
  path: getDefaultRulesetOverlayPath(),
});
