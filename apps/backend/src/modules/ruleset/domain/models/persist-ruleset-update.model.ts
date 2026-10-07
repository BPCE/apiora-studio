import type { RulesetGitFields } from './ruleset.model';

export interface PersistRulesetUpdateModel {
  name?: string;
  slug?: string;
  description?: string;
  storageKey?: string;
  git?: RulesetGitFields | null;
}
