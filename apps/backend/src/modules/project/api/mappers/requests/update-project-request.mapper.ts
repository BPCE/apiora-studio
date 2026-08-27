import type { UpdateProjectRequestDto } from '@modules/project/api/dtos/requests/update-project-request.dto';
import type { UpdateProjectModel } from '@modules/project/domain/models/update-project.model';

export class UpdateProjectRequestMapper {
  static toModel(
    workspaceId: string,
    projectId: string,
    dto: UpdateProjectRequestDto,
  ): UpdateProjectModel {
    return {
      workspaceId,
      projectId,
      title: dto.title,
      currentStep: dto.currentStep,
      activeRulesetId: dto.activeRulesetId,
    };
  }
}
