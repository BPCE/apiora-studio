import type { RulesetSource } from '@apiora/contracts';

import type { RulesetGitFields, RulesetModel } from '../models/ruleset.model';

export interface InsertRulesetInput {
  id: string;
  name: string;
  slug: string;
  description: string;
  source: RulesetSource;
  isPlatformDefault: boolean;
  storageKey: string;
  git?: RulesetGitFields | null;
}

export interface UpdateRulesetRecordInput {
  name?: string;
  slug?: string;
  description?: string;
  storageKey?: string;
  git?: RulesetGitFields | null;
}

export interface RulesetPort {
  list(): Promise<RulesetModel[]>;
  findById(id: string): Promise<RulesetModel | null>;
  findPlatformDefault(): Promise<RulesetModel | null>;
  findBySlug(slug: string): Promise<RulesetModel | null>;
  insert(input: InsertRulesetInput): Promise<RulesetModel>;
  update(
    id: string,
    input: UpdateRulesetRecordInput,
  ): Promise<RulesetModel | null>;
  deleteById(id: string): Promise<boolean>;
  listProjectsUsing(
    rulesetId: string,
  ): Promise<Array<{ id: string; title: string }>>;
}
