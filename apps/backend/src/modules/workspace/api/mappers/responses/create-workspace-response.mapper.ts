import type { CreateWorkspaceResponseDto } from '@modules/workspace/api/dtos/responses/create-workspace-response.dto';
import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';

export class CreateWorkspaceResponseMapper {
  static toResponse(model: WorkspaceModel): CreateWorkspaceResponseDto {
    const response: CreateWorkspaceResponseDto = {
      id: model.id,
      name: model.name,
      slug: model.slug,
      email: model.email,
      status: model.status,
      createdAt: model.createdAt.toISOString(),
      updatedAt: model.updatedAt.toISOString(),
    };

    return response;
  }
}
