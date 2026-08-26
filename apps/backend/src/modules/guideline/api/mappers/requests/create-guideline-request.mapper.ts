import type { CreateGuidelineRequestDto } from '@modules/guideline/api/dtos/requests/create-guideline-request.dto';
import type { CreateGuidelineModel } from '@modules/guideline/domain/models/create-guideline.model';

export class CreateGuidelineRequestMapper {
  static toModel(dto: CreateGuidelineRequestDto): CreateGuidelineModel {
    return {
      title: dto.title,
      content: dto.content,
    };
  }
}
