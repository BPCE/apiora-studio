import type { PersistProjectModel } from '@modules/project/domain/models/persist-project.model';
import type { CreateProjectEntity } from '@modules/project/spi/entities/project.entity';

export class CreateProjectEntityMapper {
  static toEntity(model: PersistProjectModel): CreateProjectEntity {
    return {
      workspaceId: model.workspaceId,
      title: model.title,
      slug: model.slug,
      description: model.description,
      projectType: model.projectType,
      specFamily: model.specFamily,
      specVersion: model.specVersion,
      documentVersion: model.documentVersion,
      currentStep: model.currentStep,
    };
  }
}
