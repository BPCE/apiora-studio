import type { RulesetRef } from './types';

export const rulesetRefKey = (ref: RulesetRef): string => {
  if (ref.kind === 'builtin') {
    return `builtin:${ref.id}`;
  }

  return `file:${ref.path}`;
};
