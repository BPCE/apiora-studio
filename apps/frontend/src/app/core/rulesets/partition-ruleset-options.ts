import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_PRESET_SLUGS,
  type Ruleset,
} from '@apiora/contracts';

export type PartitionedRulesets = {
  /** Built-in presets in fixed order (Business API -> Universal -> Main). */
  presets: Ruleset[];
  /** Uploaded / Git-imported catalogue rulesets, sorted by name. */
  customs: Ruleset[];
};

/**
 * Split catalogue rulesets for pickers: platform presets first, then customs.
 */
export const partitionRulesetOptions = (
  rulesets: readonly Ruleset[],
): PartitionedRulesets => {
  const bySlug = new Map(rulesets.map((item) => [item.slug, item]));
  const presets = PLATFORM_RULESET_PRESET_SLUGS.flatMap((slug) => {
    const match = bySlug.get(slug);
    return match ? [match] : [];
  });
  const presetIds = new Set(presets.map((item) => item.id));

  const customs = rulesets
    .filter((item) => !presetIds.has(item.id))
    .slice()
    .sort((left, right) =>
      left.name.localeCompare(right.name, undefined, { sensitivity: 'base' }),
    );

  return { presets, customs };
};

export const platformDefaultRuleset = (
  rulesets: readonly Ruleset[],
): Ruleset | null =>
  rulesets.find((item) => item.isPlatformDefault) ??
  rulesets.find((item) => item.slug === PLATFORM_DEFAULT_PRESET.slug) ??
  null;
