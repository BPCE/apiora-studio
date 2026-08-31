import type { CreateRulesetRequestDto } from '@modules/ruleset/api/dtos/requests/create-ruleset-request.dto';
import type { CreateRulesetModel } from '@modules/ruleset/domain/models/create-ruleset.model';

export class CreateRulesetRequestMapper {
  static toModel(dto: CreateRulesetRequestDto): CreateRulesetModel {
    return {
      name: dto.name,
      description: dto.description ?? '',
      repoUrl: dto.repoUrl,
      ref: dto.ref,
      entryPath: dto.entryPath,
      sourceUrl: dto.sourceUrl,
    };
  }
}
