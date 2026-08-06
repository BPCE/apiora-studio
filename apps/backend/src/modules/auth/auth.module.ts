import { Module } from '@nestjs/common';

import { SecurityModule } from '@infrastructure/security/security.module';
import { WorkspaceModule } from '@modules/workspace/workspace.module';

import { AuthController } from './api/controllers/auth.controller';
import { LoginUseCase } from './domain/use-cases/login.use-case';

@Module({
  imports: [SecurityModule, WorkspaceModule],
  controllers: [AuthController],
  providers: [LoginUseCase],
})
export class AuthModule {}
