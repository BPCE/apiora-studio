import { filterOasCheckDiagnostics } from '@apiora/oas-diagnostics';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { buildRulesetFilePath } from '@common/utils/build-ruleset-file-path.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import {
  RULESET_PORT,
  SPECTRAL_RUNNER_PORT,
} from '@infrastructure/tokens/port.tokens';
import { OasCheckRulesetNotFoundError } from '@modules/oas-check/domain/errors/oas-check.error';

import type { SpectralRunnerPort } from '@infrastructure/lint/spectral-runner.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { CheckOasModel } from '../models/check-oas.model';
import type {
  OasCheckProblemModel,
  OasCheckResultModel,
} from '../models/oas-check-result.model';

@Injectable()
export class CheckOasUseCase {
  private readonly logger = new Logger(CheckOasUseCase.name);

  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(SPECTRAL_RUNNER_PORT)
    private readonly spectralRunnerPort: SpectralRunnerPort,
    private readonly configurationService: ConfigurationService,
  ) {}

  async execute(model: CheckOasModel): Promise<OasCheckResultModel> {
    const { rulesetId, rulesetFilePath } = await this.resolveRuleset(
      model.rulesetId,
    );

    const diagnostics = filterOasCheckDiagnostics(
      await this.spectralRunnerPort.lintContent(model.content, {
        rulesetFilePath,
        attachPositions: true,
      }),
    );

    const problems: OasCheckProblemModel[] = diagnostics
      .filter(
        (item): item is typeof item & { severity: 'error' | 'warn' | 'info' } =>
          item.severity === 'error' ||
          item.severity === 'warn' ||
          item.severity === 'info',
      )
      .map((item) => ({
        severity: item.severity,
        code: item.code,
        message: item.message,
        path: item.path || undefined,
        line: item.line,
        column: item.column,
      }));

    const summary = {
      error: problems.filter((item) => item.severity === 'error').length,
      warn: problems.filter((item) => item.severity === 'warn').length,
      info: problems.filter((item) => item.severity === 'info').length,
    };

    return {
      ok: summary.error === 0,
      summary,
      problems,
      rulesetId,
    };
  }

  private async resolveRuleset(
    requestedId: string | null,
  ): Promise<{ rulesetId: string | null; rulesetFilePath?: string }> {
    const ruleset = requestedId
      ? await this.rulesetPort.findById(requestedId)
      : await this.rulesetPort.findPlatformDefault();

    if (!ruleset) {
      if (requestedId) {
        throw new OasCheckRulesetNotFoundError(requestedId);
      }
      this.logger.warn(
        'Platform default ruleset missing; falling back to env default ruleset',
      );
      return { rulesetId: null };
    }

    return {
      rulesetId: ruleset.id,
      rulesetFilePath: buildRulesetFilePath(
        this.configurationService.storageRoot,
        ruleset.storageKey,
      ),
    };
  }
}
