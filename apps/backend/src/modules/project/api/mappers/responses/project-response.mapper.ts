import type { ProjectResponseDto } from '@modules/project/api/dtos/responses/project-response.dto';
import type { ProjectModel } from '@modules/project/domain/models/project.model';

export class ProjectResponseMapper {
  static toResponse(project: ProjectModel): ProjectResponseDto {
    return {
      id: project.id,
      workspaceId: project.workspaceId,
      title: project.title,
      slug: project.slug,
      description: project.description,
      projectType: project.projectType,
      specFamily: project.specFamily,
      specVersion: project.specVersion,
      documentVersion: project.documentVersion,
      currentStep: project.currentStep,
      activeRulesetId: project.activeRulesetId,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };
  }
}
