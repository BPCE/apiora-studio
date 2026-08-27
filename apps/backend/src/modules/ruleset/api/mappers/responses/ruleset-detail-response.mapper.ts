import { RulesetResponseMapper } from './ruleset-response.mapper';

import type { RulesetDetailResponseDto } from '@modules/ruleset/api/dtos/responses/ruleset-detail-response.dto';
import type { RulesetDetailModel } from '@modules/ruleset/domain/models/ruleset.model';

export class RulesetDetailResponseMapper {
  static toResponse(model: RulesetDetailModel): RulesetDetailResponseDto {
    return {
      ...RulesetResponseMapper.toResponse(model),
      content: model.content,
    };
  }
}
