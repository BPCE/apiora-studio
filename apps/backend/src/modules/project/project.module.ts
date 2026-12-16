import { Module } from '@nestjs/common';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  SPEC_REVISION_PORT,
} from '@shared/tokens/port.tokens';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { getDb } from '@infrastructure/database/drizzle.client';
import { SpecRevisionAdapter } from '@infrastructure/database/spec-revision.adapter';
import { LintModule } from '@infrastructure/lint/lint.module';
import { LintTransitionService } from '@infrastructure/lint/lint-transition.service';
import { RulesetRelintService } from '@infrastructure/lint/ruleset-relint.service';
import { StorageModule } from '@infrastructure/storage/storage.module';
import { RulesetModule } from '@modules/ruleset/ruleset.module';

import { ProjectController } from './api/controllers/project.controller';
import { ProjectSpecRevisionService } from './domain/services/project-spec-revision.service';
import { CreateProjectUseCase } from './domain/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from './domain/use-cases/delete-project.use-case';
import { GetProjectUseCase } from './domain/use-cases/get-project.use-case';
import { GetProjectLintUseCase } from './domain/use-cases/get-project-lint.use-case';
import { GetProjectLintDiagnosticsUseCase } from './domain/use-cases/get-project-lint-diagnostics.use-case';
import { GetProjectSpecUseCase } from './domain/use-cases/get-project-spec.use-case';
import { ImportProjectUseCase } from './domain/use-cases/import-project.use-case';
import { ListProjectsUseCase } from './domain/use-cases/list-projects.use-case';
import { SaveProjectSpecUseCase } from './domain/use-cases/save-project-spec.use-case';
import { UpdateProjectUseCase } from './domain/use-cases/update-project.use-case';
import { ProjectAdapter } from './spi/adapters/project.adapter';
import { ProjectLintAdapter } from './spi/adapters/project-lint.adapter';

@Module({
  imports: [StorageModule, LintModule, RulesetModule],
  controllers: [ProjectController],
  providers: [
    LintTransitionService,
    RulesetRelintService,
    ProjectSpecRevisionService,
    {
      provide: SPEC_REVISION_PORT,
      inject: [ConfigurationService],
      useFactory: (config: ConfigurationService) =>
        new SpecRevisionAdapter(getDb(), config.linterEngineId),
    },
    CreateProjectUseCase,
    ImportProjectUseCase,
    ListProjectsUseCase,
    GetProjectUseCase,
    GetProjectSpecUseCase,
    SaveProjectSpecUseCase,
    GetProjectLintUseCase,
    GetProjectLintDiagnosticsUseCase,
    UpdateProjectUseCase,
    DeleteProjectUseCase,
    ProjectAdapter,
    ProjectLintAdapter,
    {
      provide: PROJECT_PORT,
      useExisting: ProjectAdapter,
    },
    {
      provide: PROJECT_LINT_PORT,
      useExisting: ProjectLintAdapter,
    },
  ],
})
export class ProjectModule {}
