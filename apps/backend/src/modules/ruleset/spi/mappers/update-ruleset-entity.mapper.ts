import { rulesetGitToColumns } from './ruleset-git-columns.mapper';

import type { PersistRulesetUpdateModel } from '@modules/ruleset/domain/models/persist-ruleset-update.model';
import type { CreateRulesetEntity } from '@modules/ruleset/spi/entities/ruleset.entity';

type UpdateRulesetEntity = Partial<
  Pick<
    CreateRulesetEntity,
    | 'name'
    | 'slug'
    | 'description'
    | 'storageKey'
    | 'repoUrl'
    | 'ref'
    | 'entryPath'
    | 'commitSha'
    | 'syncedAt'
  >
> & {
  updatedAt: Date;
};

export class UpdateRulesetEntityMapper {
  static toEntity(model: PersistRulesetUpdateModel): UpdateRulesetEntity {
    return {
      ...(model.name !== undefined ? { name: model.name } : {}),
      ...(model.slug !== undefined ? { slug: model.slug } : {}),
      ...(model.description !== undefined
        ? { description: model.description }
        : {}),
      ...(model.storageKey !== undefined
        ? { storageKey: model.storageKey }
        : {}),
      ...(model.git !== undefined ? rulesetGitToColumns(model.git) : {}),
      updatedAt: new Date(),
    };
  }
}
