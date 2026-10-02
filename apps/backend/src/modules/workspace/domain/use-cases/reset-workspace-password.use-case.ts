import { Inject, Injectable } from '@nestjs/common';
import {
  PASSWORD_HASHER_PORT,
  WORKSPACE_PORT,
} from '@shared/tokens/port.tokens';

import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';

import { WorkspaceNotFoundError } from '../errors/workspace.error';

import type { ResetWorkspacePasswordModel } from '../models/reset-workspace-password.model';
import type { WorkspacePort } from '../ports/workspace.port';

@Injectable()
export class ResetWorkspacePasswordUseCase {
  constructor(
    @Inject(WORKSPACE_PORT) private readonly workspacePort: WorkspacePort,
    @Inject(PASSWORD_HASHER_PORT)
    private readonly passwordHasher: PasswordHasherPort,
  ) {}

  async execute(model: ResetWorkspacePasswordModel): Promise<void> {
    const workspace = await this.workspacePort.findById(model.workspaceId);
    if (!workspace) {
      throw new WorkspaceNotFoundError(model.workspaceId);
    }

    const passwordHash = await this.passwordHasher.hash(model.password);
    const updated = await this.workspacePort.updatePasswordHash(
      model.workspaceId,
      passwordHash,
    );

    if (!updated) {
      throw new WorkspaceNotFoundError(model.workspaceId);
    }
  }
}
