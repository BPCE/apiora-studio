import { GuidelineResponseMapper } from '@modules/guideline/api/mappers/responses/guideline-response.mapper';

import type { ListGuidelinesResponseDto } from '@modules/guideline/api/dtos/responses/list-guidelines-response.dto';
import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';

export class ListGuidelinesResponseMapper {
  static toResponse(items: GuidelineModel[]): ListGuidelinesResponseDto {
    return {
      items: items.map((model) => GuidelineResponseMapper.toResponse(model)),
    };
  }
}
