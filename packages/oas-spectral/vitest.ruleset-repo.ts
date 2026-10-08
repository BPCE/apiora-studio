/** GitHub clone URL used only by package unit tests (not a runtime default). */
export const VITEST_RULESET_REPO_URL =
  'https://github.com/BPCE/bpce-api-guidelines-rulesets.git';

/** Platform-default entry under rulesets/ (Business API). */
export const VITEST_DEFAULT_ENTRY_FILE =
  'main-businessapi-release-ruleset.yaml';

export const VITEST_REQUIRED_ENTRY_FILES = [
  'main-businessapi-release-ruleset.yaml',
  'main-universal-ruleset.yaml',
  'main-ruleset.yaml',
] as const;
