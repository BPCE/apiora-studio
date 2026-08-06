import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { ConfigurationModule } from './infrastructure/config/configuration.module';
import { LintModule } from './infrastructure/lint/lint.module';
import { JwtAuthGuard } from './infrastructure/security/guards/jwt-auth.guard';
import { SecurityModule } from './infrastructure/security/security.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { ProjectModule } from './modules/project/project.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';

@Module({
  imports: [
    ConfigurationModule,
    StorageModule,
    LintModule,
    SecurityModule,
    AdminModule,
    AuthModule,
    WorkspaceModule,
    ProjectModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
})
export class AppModule {}
