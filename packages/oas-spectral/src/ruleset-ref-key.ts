import type { RulesetRef } from './types';

export const rulesetRefKey = (ref: RulesetRef): string => {
  if (ref.kind === 'builtin') {
    return `builtin:${ref.id}`;
  }

  if (ref.kind === 'bundle') return `bundle:${ref.hash}`;

  return `file:${ref.path}`;
};
