import type { UpdateRulesetRequestDto } from '@modules/ruleset/api/dtos/requests/update-ruleset-request.dto';
import type { UpdateRulesetModel } from '@modules/ruleset/domain/models/update-ruleset.model';

export class UpdateRulesetRequestMapper {
  static toModel(dto: UpdateRulesetRequestDto): UpdateRulesetModel {
    return {
      name: dto.name,
      description: dto.description,
      repoUrl: dto.repoUrl,
      ref: dto.ref,
      entryPath: dto.entryPath,
      sourceUrl: dto.sourceUrl,
    };
  }
}
