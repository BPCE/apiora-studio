import type { PersistRulesetModel } from '../models/persist-ruleset.model';
import type { PersistRulesetUpdateModel } from '../models/persist-ruleset-update.model';
import type { RulesetModel } from '../models/ruleset.model';

export interface RulesetPort {
  list(): Promise<RulesetModel[]>;
  findById(id: string): Promise<RulesetModel | null>;
  findPlatformDefault(): Promise<RulesetModel | null>;
  findBySlug(slug: string): Promise<RulesetModel | null>;
  insert(model: PersistRulesetModel): Promise<RulesetModel>;
  update(
    id: string,
    model: PersistRulesetUpdateModel,
  ): Promise<RulesetModel | null>;
  deleteById(id: string): Promise<boolean>;
}
