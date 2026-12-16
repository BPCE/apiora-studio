import { toRulesetGitSync } from '@modules/ruleset/domain/models/ruleset.model';

import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';
import type { RulesetEntity } from '@modules/ruleset/spi/entities/ruleset.entity';

export class RulesetDomainMapper {
  static toModel(
    entity: RulesetEntity & { activeVersionId?: string | null },
  ): RulesetModel {
    return {
      id: entity.id,
      activeVersionId: entity.activeVersionId ?? null,
      name: entity.name,
      slug: entity.slug,
      description: entity.description,
      source: entity.source,
      isPlatformDefault: entity.isPlatformDefault,
      storageKey: entity.storageKey,
      git: toRulesetGitSync({
        repoUrl: entity.repoUrl,
        ref: entity.ref,
        entryPath: entity.entryPath,
        commitSha: entity.commitSha,
        syncedAt: entity.syncedAt,
      }),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
