import type { CheckOasRequestDto } from '@modules/oas-check/api/dtos/requests/check-oas-request.dto';
import type { CheckOasModel } from '@modules/oas-check/domain/models/check-oas.model';

export class CheckOasRequestMapper {
  static toModel(dto: CheckOasRequestDto): CheckOasModel {
    return {
      content: dto.content,
      rulesetId: dto.rulesetId ?? null,
    };
  }
}
