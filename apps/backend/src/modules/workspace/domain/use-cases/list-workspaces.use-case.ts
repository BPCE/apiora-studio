import { Inject, Injectable } from '@nestjs/common';

import { WORKSPACE_PORT } from '@infrastructure/tokens/port.tokens';

import type { ListWorkspacesModel } from '@modules/workspace/domain/models/list-workspaces.model';
import type { WorkspacePort } from '../ports/workspace.port';

@Injectable()
export class ListWorkspacesUseCase {
  constructor(
    @Inject(WORKSPACE_PORT) private readonly workspacePort: WorkspacePort,
  ) {}

  async execute(page: number, limit: number): Promise<ListWorkspacesModel> {
    return this.workspacePort.list(page, limit);
  }
}
