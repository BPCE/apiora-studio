import {
  lintOpenApiContentOffThread,
  lintOpenApiFileOffThread,
  resolveDefaultRulesetRef,
} from '@apiora/oas-spectral';
import { Injectable } from '@nestjs/common';

import type {
  SpectralDiagnosticModel,
  SpectralLintContentOptions,
  SpectralLintFileOptions,
  SpectralRunnerPort,
} from '@shared/ports/spectral-runner.port';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';
import { applyStudioLintPolicy } from '@infrastructure/lint/studio-lint-diagnostics.util';

@Injectable()
export class SpectralRunnerAdapter implements SpectralRunnerPort {
  constructor(
    private readonly configurationService: ConfigurationService,
    private readonly rulesetCacheService: RulesetCacheService,
  ) {}

  async lintFile(
    specFilePath: string,
    options?: SpectralLintFileOptions,
  ): Promise<SpectralDiagnosticModel[]> {
    const diagnostics = await this.runLint(
      async (rulesetRef) =>
        lintOpenApiFileOffThread(specFilePath, {
          attachPositions: false,
          rulesetRef,
        }),
      options?.rulesetFilePath,
    );

    return applyStudioLintPolicy(diagnostics);
  }

  async lintContent(
    content: string,
    options?: SpectralLintContentOptions,
  ): Promise<SpectralDiagnosticModel[]> {
    const attachPositions = options?.attachPositions !== false;
    const diagnostics = await this.runLint(
      async (rulesetRef) =>
        lintOpenApiContentOffThread(content, {
          attachPositions,
          rulesetRef,
        }),
      options?.rulesetFilePath,
    );

    return applyStudioLintPolicy(diagnostics);
  }

  private async runLint(
    run: (
      rulesetRef:
        | ReturnType<typeof resolveDefaultRulesetRef>
        | { kind: 'file'; path: string },
    ) => Promise<SpectralDiagnosticModel[]>,
    rulesetFilePath?: string,
  ): Promise<SpectralDiagnosticModel[]> {
    const cataloguePath = rulesetFilePath?.trim();

    if (!cataloguePath) {
      await this.rulesetCacheService.ensureReady();
    }

    const rulesetRef = cataloguePath
      ? ({ kind: 'file', path: cataloguePath } as const)
      : resolveDefaultRulesetRef(this.configurationService.rulesetPath);

    return run(rulesetRef);
  }
}
