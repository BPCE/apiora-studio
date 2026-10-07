import type { RulesetSource } from '@apiora/contracts';

import type { RulesetGitFields } from './ruleset.model';

export interface PersistRulesetModel {
  id: string;
  name: string;
  slug: string;
  description: string;
  source: RulesetSource;
  isPlatformDefault: boolean;
  storageKey: string;
  git?: RulesetGitFields | null;
}
