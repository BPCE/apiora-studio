import type { ListGuidelinesResponseDto } from '@modules/guideline/api/dtos/responses/list-guidelines-response.dto';
import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';

export class ListGuidelinesResponseMapper {
  static toResponse(items: GuidelineModel[]): ListGuidelinesResponseDto {
    return {
      items: items.map((model) => ({
        id: model.id,
        title: model.title,
        content: model.content,
        createdAt: model.createdAt.toISOString(),
        updatedAt: model.updatedAt.toISOString(),
      })),
    };
  }
}
