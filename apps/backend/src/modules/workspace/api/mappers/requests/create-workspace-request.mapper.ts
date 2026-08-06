import type { CreateWorkspaceRequestDto } from '@modules/workspace/api/dtos/requests/create-workspace-request.dto';
import type { CreateWorkspaceModel } from '@modules/workspace/domain/models/create-workspace.model';

export class CreateWorkspaceRequestMapper {
  static toModel(dto: CreateWorkspaceRequestDto): CreateWorkspaceModel {
    return {
      name: dto.name,
      email: dto.email,
      password: dto.password,
    };
  }
}
