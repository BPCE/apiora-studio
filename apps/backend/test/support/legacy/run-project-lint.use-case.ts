import { hasLintErrors } from '@apiora/oas-diagnostics';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  PROJECT_LINT_PORT,
  PROJECT_PORT,
  RULESET_PORT,
  SPECTRAL_RUNNER_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { SpectralRunnerPort } from '@shared/ports/spectral-runner.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { buildProjectSpecFilePath } from '@common/utils/build-project-spec-file-path.util';
import { buildRulesetFilePath } from '@common/utils/build-ruleset-file-path.util';
import { buildProjectSpecStorageKey } from '@common/utils/project-spec-storage-key.util';
import { ProjectNotFoundError } from '@modules/project/domain/errors/project.error';
import { ProjectSpecRevisionService } from '@modules/project/domain/services/project-spec-revision.service';

import type { RunProjectLintModel } from '@modules/project/domain/models/run-project-lint.model';
import type { ProjectPort } from '@modules/project/domain/ports/project.port';
import type { ProjectLintPort } from '@modules/project/domain/ports/project-lint.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

@Injectable()
export class RunProjectLintUseCase {
  private readonly logger = new Logger(RunProjectLintUseCase.name);

  constructor(
    @Inject(PROJECT_PORT) private readonly projectPort: ProjectPort,
    @Inject(PROJECT_LINT_PORT)
    private readonly projectLintPort: ProjectLintPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(SPECTRAL_RUNNER_PORT)
    private readonly spectralRunnerPort: SpectralRunnerPort,
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
    @Optional() private readonly specRevisions?: ProjectSpecRevisionService,
  ) {}

  async execute(model: RunProjectLintModel): Promise<boolean> {
    const project = await this.projectPort.findById(
      model.workspaceId,
      model.projectId,
    );

    if (!project) {
      throw new ProjectNotFoundError(model.projectId);
    }

    const snapshot = await this.specRevisions?.read(
      model.workspaceId,
      model.projectId,
    );

    if (snapshot) {
      const bundle = await this.specRevisions!.activeBundle(project.id);
      const { rulesetId, rulesetFilePath } = bundle
        ? { rulesetId: bundle.rulesetId, rulesetFilePath: undefined }
        : await this.resolveRuleset(project.activeRulesetId);
      const analysis = bundle
        ? await this.spectralRunnerPort.lintContentAnalysis(snapshot.content, {
            rulesetBundle: bundle,
          })
        : undefined;
      const diagnostics =
        analysis?.studio ??
        (await this.spectralRunnerPort.lintContent(snapshot.content, {
          rulesetFilePath,
        }));
      return this.specRevisions!.publishLegacy(
        {
          projectId: project.id,
          lintedAt: new Date(),
          hasErrors: hasLintErrors(diagnostics),
          diagnostics,
          rulesetId,
        },
        snapshot.revision,
        snapshot.generation,
        bundle?.versionId,
        undefined,
        analysis && bundle
          ? {
              ...analysis,
              snapshotHash: snapshot.reference.contentHash,
              bundleHash: bundle.hash,
            }
          : undefined,
      );
    }

    if ((project.specRevision ?? 0n) > 0n)
      throw new Error('Current immutable snapshot is missing');

    const bundle = await this.specRevisions?.activeBundle(project.id);

    if (bundle) {
      const generation = await this.specRevisions!.beginLegacyFile(
        project.id,
        bundle.versionId,
      );

      if (generation === null) return false;

      const diagnostics = await this.spectralRunnerPort.lintFile(
        buildProjectSpecFilePath(
          this.appConfig.storageRoot,
          model.workspaceId,
          project.id,
        ),
        { rulesetBundle: bundle },
      );
      return this.specRevisions!.publishLegacy(
        {
          projectId: project.id,
          lintedAt: new Date(),
          hasErrors: hasLintErrors(diagnostics),
          diagnostics,
          rulesetId: bundle.rulesetId,
        },
        0n,
        generation,
        bundle.versionId,
        model.promotionLease,
      );
    }

    const storageKey = buildProjectSpecStorageKey(
      model.workspaceId,
      model.projectId,
    );
    const specExists = await this.storagePort.exists(storageKey);

    if (!specExists) {
      return false;
    }

    const { rulesetId, rulesetFilePath } = await this.resolveRuleset(
      project.activeRulesetId,
    );

    const specFilePath = buildProjectSpecFilePath(
      this.appConfig.storageRoot,
      model.workspaceId,
      model.projectId,
    );
    const diagnostics = await this.spectralRunnerPort.lintFile(specFilePath, {
      rulesetFilePath,
    });
    const lintedAt = new Date();

    await this.projectLintPort.upsert({
      projectId: model.projectId,
      lintedAt,
      hasErrors: hasLintErrors(diagnostics),
      diagnostics,
      rulesetId,
    });
    return true;
  }

  private async resolveRuleset(
    activeRulesetId: string | null,
  ): Promise<{ rulesetId: string | null; rulesetFilePath?: string }> {
    const ruleset = activeRulesetId
      ? await this.rulesetPort.findById(activeRulesetId)
      : await this.rulesetPort.findPlatformDefault();

    if (!ruleset) {
      if (activeRulesetId) {
        this.logger.warn(
          `Active ruleset ${activeRulesetId} missing; falling back to env default ruleset`,
        );
      } else {
        this.logger.warn(
          'Platform default ruleset missing; falling back to env default ruleset',
        );
      }

      return { rulesetId: null };
    }

    const rulesetFilePath = buildRulesetFilePath(
      this.appConfig.storageRoot,
      ruleset.storageKey,
    );
    return { rulesetId: ruleset.id, rulesetFilePath };
  }
}
