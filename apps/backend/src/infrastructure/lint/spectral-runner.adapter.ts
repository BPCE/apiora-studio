import {
  lintOpenApiFile,
  resolveDefaultRulesetRef,
} from '@apiora/oas-spectral';
import { Injectable } from '@nestjs/common';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';
import { applyStudioLintPolicy } from '@infrastructure/lint/studio-lint-diagnostics.util';

import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';
import type { SpectralRunnerPort } from './spectral-runner.port';

@Injectable()
export class SpectralRunnerAdapter implements SpectralRunnerPort {
  constructor(
    private readonly configurationService: ConfigurationService,
    private readonly rulesetCacheService: RulesetCacheService,
  ) {}

  async lintFile(specFilePath: string): Promise<ProjectLintDiagnosticModel[]> {
    await this.rulesetCacheService.ensureReady();

    const rulesetRef = resolveDefaultRulesetRef(
      this.configurationService.rulesetPath,
    );

    const diagnostics = await lintOpenApiFile(specFilePath, {
      attachPositions: false,
      rulesetRef,
    });

    return applyStudioLintPolicy(diagnostics);
  }
}
