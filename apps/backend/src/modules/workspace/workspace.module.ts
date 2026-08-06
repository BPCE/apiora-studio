import { Module } from '@nestjs/common';

import { SecurityModule } from '@infrastructure/security/security.module';
import { WORKSPACE_PORT } from '@infrastructure/tokens/port.tokens';

import { WorkspaceController } from './api/controllers/workspace.controller';
import { CreateWorkspaceUseCase } from './domain/use-cases/create-workspace.use-case';
import { DeleteWorkspaceUseCase } from './domain/use-cases/delete-workspace.use-case';
import { ListWorkspacesUseCase } from './domain/use-cases/list-workspaces.use-case';
import { ResetWorkspacePasswordUseCase } from './domain/use-cases/reset-workspace-password.use-case';
import { UpdateWorkspaceStatusUseCase } from './domain/use-cases/update-workspace-status.use-case';
import { WorkspaceAdapter } from './spi/adapters/workspace.adapter';

@Module({
  imports: [SecurityModule],
  controllers: [WorkspaceController],
  providers: [
    CreateWorkspaceUseCase,
    DeleteWorkspaceUseCase,
    ListWorkspacesUseCase,
    ResetWorkspacePasswordUseCase,
    UpdateWorkspaceStatusUseCase,
    WorkspaceAdapter,
    {
      provide: WORKSPACE_PORT,
      useExisting: WorkspaceAdapter,
    },
  ],
  exports: [WORKSPACE_PORT],
})
export class WorkspaceModule {}
