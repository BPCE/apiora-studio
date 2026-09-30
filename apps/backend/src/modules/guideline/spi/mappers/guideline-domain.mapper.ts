import type { GuidelineModel } from '@modules/guideline/domain/models/guideline.model';
import type { GuidelineEntity } from '@modules/guideline/spi/entities/guideline.entity';

export class GuidelineDomainMapper {
  static toModel(entity: GuidelineEntity): GuidelineModel {
    return {
      id: entity.id,
      title: entity.title,
      content: entity.content,
      position: entity.position,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
