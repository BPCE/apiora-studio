import type { ProjectModel } from '@modules/project/domain/models/project.model';
import type { ProjectEntity } from '@modules/project/spi/entities/project.entity';

export class ProjectDomainMapper {
  static toModel(entity: ProjectEntity): ProjectModel {
    return {
      id: entity.id,
      specRevision: entity.specRevision,
      workspaceId: entity.workspaceId,
      title: entity.title,
      slug: entity.slug,
      description: entity.description,
      projectType: entity.projectType,
      specFamily: entity.specFamily,
      specVersion: entity.specVersion,
      documentVersion: entity.documentVersion,
      currentStep: entity.currentStep,
      activeRulesetId: entity.activeRulesetId ?? null,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
