import type { PersistGuidelineModel } from '@modules/guideline/domain/models/persist-guideline.model';
import type { CreateGuidelineEntity } from '@modules/guideline/spi/entities/guideline.entity';

export class CreateGuidelineEntityMapper {
  static toEntity(model: PersistGuidelineModel): CreateGuidelineEntity {
    return {
      title: model.title,
      content: model.content,
      position: model.position,
    };
  }
}
