import type { UpdateGuidelineModel } from '@modules/guideline/domain/models/update-guideline.model';

export class UpdateGuidelineEntityMapper {
  static toEntity(model: UpdateGuidelineModel): {
    title: string;
    content: string;
    updatedAt: Date;
  } {
    return {
      title: model.title,
      content: model.content,
      updatedAt: new Date(),
    };
  }
}
