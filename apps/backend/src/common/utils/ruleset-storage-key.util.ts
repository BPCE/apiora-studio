export const buildRulesetCatalogPrefix = (rulesetId: string): string =>
  `catalog/rulesets-global/${rulesetId}`;

export const buildRulesetStorageKey = (rulesetId: string): string =>
  `${buildRulesetCatalogPrefix(rulesetId)}/ruleset.yaml`;
