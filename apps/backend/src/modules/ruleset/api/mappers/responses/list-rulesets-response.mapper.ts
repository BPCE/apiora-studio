import { RulesetResponseMapper } from './ruleset-response.mapper';

import type { ListRulesetsResponseDto } from '@modules/ruleset/api/dtos/responses/list-rulesets-response.dto';
import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';

export class ListRulesetsResponseMapper {
  static toResponse(items: RulesetModel[]): ListRulesetsResponseDto {
    return {
      items: items.map((item) => RulesetResponseMapper.toResponse(item)),
    };
  }
}
