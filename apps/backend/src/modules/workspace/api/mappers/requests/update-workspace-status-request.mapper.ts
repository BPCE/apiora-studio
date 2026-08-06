import type { UpdateWorkspaceStatusRequestDto } from '@modules/workspace/api/dtos/requests/update-workspace-status-request.dto';
import type { UpdateWorkspaceStatusModel } from '@modules/workspace/domain/models/update-workspace-status.model';

export class UpdateWorkspaceStatusRequestMapper {
  static toModel(
    workspaceId: string,
    dto: UpdateWorkspaceStatusRequestDto,
  ): UpdateWorkspaceStatusModel {
    return {
      workspaceId,
      status: dto.status,
    };
  }
}
