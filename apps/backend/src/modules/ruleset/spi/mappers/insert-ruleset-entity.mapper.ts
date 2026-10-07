import { rulesetGitToColumns } from './ruleset-git-columns.mapper';

import type { PersistRulesetModel } from '@modules/ruleset/domain/models/persist-ruleset.model';
import type { CreateRulesetEntity } from '@modules/ruleset/spi/entities/ruleset.entity';

export class InsertRulesetEntityMapper {
  static toEntity(model: PersistRulesetModel): CreateRulesetEntity {
    return {
      id: model.id,
      name: model.name,
      slug: model.slug,
      description: model.description,
      source: model.source,
      isPlatformDefault: model.isPlatformDefault,
      storageKey: model.storageKey,
      ...rulesetGitToColumns(model.git),
    };
  }
}
