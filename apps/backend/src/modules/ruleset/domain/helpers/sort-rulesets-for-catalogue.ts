import { PLATFORM_RULESET_PRESET_SLUGS } from '@apiora/contracts';

import type { RulesetModel } from '../models/ruleset.model';

const presetRank = (slug: string): number => {
  const index = (PLATFORM_RULESET_PRESET_SLUGS as readonly string[]).indexOf(
    slug,
  );
  return index === -1 ? Number.POSITIVE_INFINITY : index;
};

/** Business API -> Universal -> Main -> other rulesets (by updatedAt desc). */
export const sortRulesetsForCatalogue = (
  rulesets: readonly RulesetModel[],
): RulesetModel[] =>
  rulesets.slice().sort((left, right) => {
    const leftPreset = presetRank(left.slug);
    const rightPreset = presetRank(right.slug);
    if (leftPreset !== rightPreset) {
      return leftPreset - rightPreset;
    }

    return right.updatedAt.getTime() - left.updatedAt.getTime();
  });
