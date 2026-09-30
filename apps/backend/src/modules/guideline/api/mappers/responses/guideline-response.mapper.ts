import type { GuidelineResponseDto } from '@modules/guideline/api/dtos/responses/guideline-response.dto';
import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';

export class GuidelineResponseMapper {
  static toResponse(model: GuidelineModel): GuidelineResponseDto {
    return {
      id: model.id,
      title: model.title,
      content: model.content,
      position: model.position,
      createdAt: model.createdAt.toISOString(),
      updatedAt: model.updatedAt.toISOString(),
    };
  }
}
