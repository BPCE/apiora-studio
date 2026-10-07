/**
 * Cross-feature read: projects still bound to a ruleset via `activeRulesetId`.
 * Lives in shared so Ruleset domain never depends on Project module/SPI.
 */
export interface ActiveRulesetProjectRef {
  id: string;
  title: string;
}

export interface ActiveRulesetUsagePort {
  listProjectsUsing(rulesetId: string): Promise<ActiveRulesetProjectRef[]>;
}
