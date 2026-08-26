import type { UpdateGuidelineRequestDto } from '@modules/guideline/api/dtos/requests/update-guideline-request.dto';
import type { UpdateGuidelineModel } from '@modules/guideline/domain/models/update-guideline.model';

export class UpdateGuidelineRequestMapper {
  static toModel(dto: UpdateGuidelineRequestDto): UpdateGuidelineModel {
    return {
      title: dto.title,
      content: dto.content,
    };
  }
}
