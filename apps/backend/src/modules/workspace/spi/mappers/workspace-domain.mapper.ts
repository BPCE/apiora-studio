import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';
import type { WorkspaceEntity } from '@modules/workspace/spi/entities/workspace.entity';

export class WorkspaceDomainMapper {
  static toModel(entity: WorkspaceEntity): WorkspaceModel {
    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      email: entity.email,
      passwordHash: entity.passwordHash,
      status: entity.status,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
