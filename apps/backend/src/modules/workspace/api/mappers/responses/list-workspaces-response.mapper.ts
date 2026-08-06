import type { Workspace } from '@apiora/contracts';

import type { ListWorkspacesResponseDto } from '@modules/workspace/api/dtos/responses/list-workspaces-response.dto';
import type { ListWorkspacesModel } from '@modules/workspace/domain/models/list-workspaces.model';
import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';

export class ListWorkspacesResponseMapper {
  static toResponse(
    result: ListWorkspacesModel,
    page: number,
    limit: number,
  ): ListWorkspacesResponseDto {
    const items = result.items.map(
      (model: WorkspaceModel): Workspace => ({
        id: model.id,
        name: model.name,
        slug: model.slug,
        email: model.email,
        status: model.status,
        createdAt: model.createdAt.toISOString(),
        updatedAt: model.updatedAt.toISOString(),
      }),
    );

    return {
      items,
      page,
      limit,
      hasNext: result.hasNext,
    };
  }
}
