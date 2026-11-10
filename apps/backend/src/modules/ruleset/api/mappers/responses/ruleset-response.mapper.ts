import type { RulesetResponseDto } from '@modules/ruleset/api/dtos/responses/ruleset-response.dto';
import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';

export class RulesetResponseMapper {
  static toResponse(model: RulesetModel): RulesetResponseDto {
    return {
      id: model.id,
      activeVersionId: model.activeVersionId ?? null,
      name: model.name,
      slug: model.slug,
      description: model.description,
      source: model.source,
      isPlatformDefault: model.isPlatformDefault,
      git: model.git,
      createdAt: model.createdAt.toISOString(),
      updatedAt: model.updatedAt.toISOString(),
    };
  }
}
