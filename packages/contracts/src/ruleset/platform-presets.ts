/**
 * Built-in BPCE Spectral presets. Seeded at backend startup from the
 * DEFAULT_RULESET_REPO_URL clone (`rulesets/` tree). Display / list order is fixed.
 * Business API is the sole `isPlatformDefault` (null activeRulesetId / rulesetId).
 */
export const PLATFORM_RULESET_PRESETS = [
  {
    name: 'Business API (default)',
    slug: 'bpce-business-api',
    entryFile: 'main-businessapi-release-ruleset.yaml',
    isPlatformDefault: true,
    description: 'BPCE Business API ruleset.',
  },
  {
    name: 'Universal',
    slug: 'bpce-universal',
    entryFile: 'main-universal-ruleset.yaml',
    isPlatformDefault: false,
    description: 'BPCE universal ruleset.',
  },
  {
    name: 'Main',
    slug: 'bpce-main',
    entryFile: 'main-ruleset.yaml',
    isPlatformDefault: false,
    description: 'BPCE main ruleset.',
  },
] as const;

export type PlatformRulesetPreset = (typeof PLATFORM_RULESET_PRESETS)[number];

export const PLATFORM_DEFAULT_PRESET = PLATFORM_RULESET_PRESETS[0];

export const PLATFORM_RULESET_PRESET_SLUGS = PLATFORM_RULESET_PRESETS.map(
  (preset) => preset.slug,
);

export const PLATFORM_RULESET_ENTRY_FILES = PLATFORM_RULESET_PRESETS.map(
  (preset) => preset.entryFile,
);
