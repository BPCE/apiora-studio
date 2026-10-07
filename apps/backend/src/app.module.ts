import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { ConfigurationModule } from './infrastructure/config/configuration.module';
import { DatabaseModule } from './infrastructure/database/database.module';
import { HealthModule } from './infrastructure/health/health.module';
import { LintModule } from './infrastructure/lint/lint.module';
import { JwtAuthGuard } from './infrastructure/security/guards/jwt-auth.guard';
import { SecurityModule } from './infrastructure/security/security.module';
import { StorageModule } from './infrastructure/storage/storage.module';
import { AdminAuthModule } from './modules/admin-auth/admin-auth.module';
import { AuthModule } from './modules/auth/auth.module';
import { GuidelineModule } from './modules/guideline/guideline.module';
import { InfoExtensionModule } from './modules/info-extension/info-extension.module';
import { OasCheckModule } from './modules/oas-check/oas-check.module';
import { ProjectModule } from './modules/project/project.module';
import { RulesetModule } from './modules/ruleset/ruleset.module';
import { WorkspaceModule } from './modules/workspace/workspace.module';

@Module({
  imports: [
    ConfigurationModule,
    HealthModule,
    DatabaseModule,
    StorageModule,
    LintModule,
    SecurityModule,
    AdminAuthModule,
    AuthModule,
    WorkspaceModule,
    GuidelineModule,
    InfoExtensionModule,
    RulesetModule,
    OasCheckModule,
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
