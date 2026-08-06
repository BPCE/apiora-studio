import { Inject, Injectable } from '@nestjs/common';

import { buildWorkspaceStoragePrefix } from '@common/utils/project-spec-storage-key.util';
import {
  STORAGE_PORT,
  WORKSPACE_PORT,
} from '@infrastructure/tokens/port.tokens';

import { WorkspaceNotFoundError } from '../errors/workspace.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { WorkspacePort } from '../ports/workspace.port';

@Injectable()
export class DeleteWorkspaceUseCase {
  constructor(
    @Inject(WORKSPACE_PORT) private readonly workspacePort: WorkspacePort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(workspaceId: string): Promise<void> {
    const deleted = await this.workspacePort.deleteById(workspaceId);
    if (!deleted) {
      throw new WorkspaceNotFoundError(workspaceId);
    }

    const storagePrefix = buildWorkspaceStoragePrefix(workspaceId);
    await this.storagePort.deletePrefix(storagePrefix);
  }
}
