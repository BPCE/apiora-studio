import type { ResetWorkspacePasswordRequestDto } from '@modules/workspace/api/dtos/requests/reset-workspace-password-request.dto';
import type { ResetWorkspacePasswordModel } from '@modules/workspace/domain/models/reset-workspace-password.model';

export class ResetWorkspacePasswordRequestMapper {
  static toModel(
    workspaceId: string,
    dto: ResetWorkspacePasswordRequestDto,
  ): ResetWorkspacePasswordModel {
    return {
      workspaceId,
      password: dto.password,
    };
  }
}
