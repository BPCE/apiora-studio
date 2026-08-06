import { Inject, Injectable } from '@nestjs/common';

import { buildProjectStoragePrefix } from '@common/utils/project-spec-storage-key.util';
import { PROJECT_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';

import { ProjectNotFoundError } from '../errors/project.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { ProjectPort } from '../ports/project.port';

@Injectable()
export class DeleteProjectUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(workspaceId: string, projectId: string): Promise<void> {
    const project = await this.projectPort.findById(workspaceId, projectId);
    if (!project) {
      throw new ProjectNotFoundError(projectId);
    }

    const deleted = await this.projectPort.delete(workspaceId, projectId);
    if (!deleted) {
      throw new ProjectNotFoundError(projectId);
    }

    const storagePrefix = buildProjectStoragePrefix(workspaceId, projectId);
    await this.storagePort.deletePrefix(storagePrefix);
  }
}
