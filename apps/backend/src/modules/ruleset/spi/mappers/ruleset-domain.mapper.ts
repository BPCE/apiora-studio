import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';
import type { RulesetEntity } from '@modules/ruleset/spi/entities/ruleset.entity';

export class RulesetDomainMapper {
  static toModel(entity: RulesetEntity): RulesetModel {
    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      description: entity.description,
      source: entity.source,
      isPlatformDefault: entity.isPlatformDefault,
      storageKey: entity.storageKey,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
