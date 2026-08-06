import { hasLintErrors } from '@apiora/oas-diagnostics';
import { Inject, Injectable } from '@nestjs/common';

import { buildProjectSpecFilePath } from '@common/utils/build-project-spec-file-path.util';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import {
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  SPECTRAL_RUNNER_PORT,
  STORAGE_PORT,
} from '@infrastructure/tokens/port.tokens';

import { ProjectNotFoundError } from '../errors/project.error';

import type { SpectralRunnerPort } from '@infrastructure/lint/spectral-runner.port';
import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RunProjectLintModel } from '../models/run-project-lint.model';
import type { ProjectPort } from '../ports/project.port';
import type { ProjectLintPort } from '../ports/project-lint.port';

@Injectable()
export class RunProjectLintUseCase {
  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(SPECTRAL_RUNNER_PORT)
    private readonly spectralRunnerPort: SpectralRunnerPort,
    private readonly configurationService: ConfigurationService,
  ) {}

  async execute(model: RunProjectLintModel): Promise<void> {
    const project = await this.projectPort.findById(
      model.workspaceId,
      model.projectId,
    );
    if (!project) {
      throw new ProjectNotFoundError(model.projectId);
    }

    const storageKey = buildProjectSpecStorageKey(
      model.workspaceId,
      model.projectId,
    );
    const specExists = await this.storagePort.exists(storageKey);
    if (!specExists) {
      return;
    }

    const specFilePath = buildProjectSpecFilePath(
      this.configurationService.storageRoot,
      model.workspaceId,
      model.projectId,
    );
    const diagnostics = await this.spectralRunnerPort.lintFile(specFilePath);
    const lintedAt = new Date();

    await this.projectLintPort.upsert({
      projectId: model.projectId,
      lintedAt,
      hasErrors: hasLintErrors(diagnostics),
      diagnostics,
      rulesetId: null,
    });
  }
}
