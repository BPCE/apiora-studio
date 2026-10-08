import { rulesetGitToColumns } from './ruleset-git-columns.mapper';

import type { PersistRulesetUpdateModel } from '@modules/ruleset/domain/models/persist-ruleset-update.model';
import type { UpdateRulesetEntity } from '@modules/ruleset/spi/entities/ruleset.entity';

export class UpdateRulesetEntityMapper {
  static toEntity(model: PersistRulesetUpdateModel): UpdateRulesetEntity {
    const entity: UpdateRulesetEntity = {
      updatedAt: new Date(),
    };

    if (model.name !== undefined) {
      entity.name = model.name;
    }
    if (model.slug !== undefined) {
      entity.slug = model.slug;
    }
    if (model.description !== undefined) {
      entity.description = model.description;
    }
    if (model.storageKey !== undefined) {
      entity.storageKey = model.storageKey;
    }
    if (model.isPlatformDefault !== undefined) {
      entity.isPlatformDefault = model.isPlatformDefault;
    }
    if (model.git !== undefined) {
      Object.assign(entity, rulesetGitToColumns(model.git));
    }

    return entity;
  }
}
