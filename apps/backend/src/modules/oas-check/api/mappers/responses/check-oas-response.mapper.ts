import type { CheckOasResponseDto } from '@modules/oas-check/api/dtos/responses/check-oas-response.dto';
import type { OasCheckResultModel } from '@modules/oas-check/domain/models/oas-check-result.model';

export class CheckOasResponseMapper {
  static toResponse(model: OasCheckResultModel): CheckOasResponseDto {
    return {
      ok: model.ok,
      summary: model.summary,
      problems: model.problems,
      problemsTruncated: model.problemsTruncated,
      rulesetId: model.rulesetId,
    };
  }
}
