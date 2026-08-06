import { getDefaultRulesetRef } from './constants';
import type { RulesetRef } from './types';

export const resolveDefaultRulesetRef = (
  rulesetFilePath?: string | null,
): RulesetRef => {
  const trimmed = rulesetFilePath?.trim();
  if (trimmed) {
    return { kind: 'file', path: trimmed };
  }

  return getDefaultRulesetRef();
};
