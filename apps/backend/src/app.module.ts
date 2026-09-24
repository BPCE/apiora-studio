import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { ConfigurationModule } from './infrastructure/config/configuration.module';
import { HealthModule } from './infrastructure/health/health.module';
import { LintModule } from './infrastructure/lint/lint.module';
import { JwtAuthGuard } from './infrastructure/security/guards/jwt-auth.guard';
import { SecurityModule } from './infrastructure/security/security.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { GuidelineModule } from './modules/guideline/guideline.module';
import { InfoExtensionModule } from './modules/info-extension/info-extension.module';
import { ProjectModule } from './modules/project/project.module';
import { RulesetModule } from './modules/ruleset/ruleset.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';

@Module({
  imports: [
    ConfigurationModule,
    HealthModule,
    StorageModule,
    LintModule,
    SecurityModule,
    AdminModule,
    AuthModule,
    WorkspaceModule,
    GuidelineModule,
    InfoExtensionModule,
    RulesetModule,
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
