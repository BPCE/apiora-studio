import { Inject, Injectable } from '@nestjs/common';

import { WORKSPACE_PORT } from '@infrastructure/tokens/port.tokens';

import { WorkspaceNotFoundError } from '../errors/workspace.error';

import type { UpdateWorkspaceStatusModel } from '../models/update-workspace-status.model';
import type { WorkspaceModel } from '../models/workspace.model';
import type { WorkspacePort } from '../ports/workspace.port';

@Injectable()
export class UpdateWorkspaceStatusUseCase {
  constructor(
    @Inject(WORKSPACE_PORT) private readonly workspacePort: WorkspacePort,
  ) {}

  async execute(model: UpdateWorkspaceStatusModel): Promise<WorkspaceModel> {
    const workspace = await this.workspacePort.findById(model.workspaceId);
    if (!workspace) {
      throw new WorkspaceNotFoundError(model.workspaceId);
    }

    const updated = await this.workspacePort.updateStatus(
      model.workspaceId,
      model.status,
    );
    if (!updated) {
      throw new WorkspaceNotFoundError(model.workspaceId);
    }

    return updated;
  }
}
