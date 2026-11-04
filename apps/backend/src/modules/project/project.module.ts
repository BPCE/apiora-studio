import { Module } from '@nestjs/common';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  SPEC_REVISION_PORT,
} from '@shared/tokens/port.tokens';

import { getDb } from '@infrastructure/database/drizzle.client';
import { SpecRevisionAdapter } from '@infrastructure/database/spec-revision.adapter';
import { LintModule } from '@infrastructure/lint/lint.module';
import { StorageModule } from '@infrastructure/storage/storage.module';
import { RulesetModule } from '@modules/ruleset/ruleset.module';

import { ProjectController } from './api/controllers/project.controller';
import { ProjectLintSchedulerService } from './domain/services/project-lint-scheduler.service';
import { ProjectSpecRevisionService } from './domain/services/project-spec-revision.service';
import { RulesetRelintService } from './domain/services/ruleset-relint.service';
import { CreateProjectUseCase } from './domain/use-cases/create-project.use-case';
import { DeleteProjectUseCase } from './domain/use-cases/delete-project.use-case';
import { GetProjectUseCase } from './domain/use-cases/get-project.use-case';
import { GetProjectLintUseCase } from './domain/use-cases/get-project-lint.use-case';
import { GetProjectSpecUseCase } from './domain/use-cases/get-project-spec.use-case';
import { ImportProjectUseCase } from './domain/use-cases/import-project.use-case';
import { ListProjectsUseCase } from './domain/use-cases/list-projects.use-case';
import { RunProjectLintUseCase } from './domain/use-cases/run-project-lint.use-case';
import { SaveProjectSpecUseCase } from './domain/use-cases/save-project-spec.use-case';
import { UpdateProjectUseCase } from './domain/use-cases/update-project.use-case';
import { ProjectAdapter } from './spi/adapters/project.adapter';
import { ProjectLintAdapter } from './spi/adapters/project-lint.adapter';

@Module({
  imports: [StorageModule, LintModule, RulesetModule],
  controllers: [ProjectController],
  providers: [
    RulesetRelintService,
    ProjectSpecRevisionService,
    {
      provide: SPEC_REVISION_PORT,
      useFactory: () => new SpecRevisionAdapter(getDb()),
    },
    CreateProjectUseCase,
    ImportProjectUseCase,
    ListProjectsUseCase,
    GetProjectUseCase,
    GetProjectSpecUseCase,
    SaveProjectSpecUseCase,
    GetProjectLintUseCase,
    RunProjectLintUseCase,
    ProjectLintSchedulerService,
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
