import type { PersistWorkspaceModel } from '@modules/workspace/domain/models/persist-workspace.model';
import type { CreateWorkspaceEntity } from '@modules/workspace/spi/entities/workspace.entity';

export class CreateWorkspaceEntityMapper {
  static toEntity(model: PersistWorkspaceModel): CreateWorkspaceEntity {
    return {
      name: model.name,
      slug: model.slug,
      email: model.email,
      passwordHash: model.passwordHash,
      status: model.status,
    };
  }
}
