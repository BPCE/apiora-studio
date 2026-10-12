import {
  isOasCheckContentTooLarge,
  OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE,
  OAS_CHECK_PROBLEMS_RETURN_MAX,
} from '@apiora/contracts';
import { isApioraCustomLintCode } from '@apiora/oas-diagnostics';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_PORT,
  SPECTRAL_RUNNER_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { SpectralRunnerPort } from '@shared/ports/spectral-runner.port';

import { buildRulesetFilePath } from '@common/utils/build-ruleset-file-path.util';
import {
  OasCheckRulesetNotFoundError,
  OasCheckValidationError,
} from '@modules/oas-check/domain/errors/oas-check.error';
import { truncateOasCheckProblems } from '@modules/oas-check/domain/helpers/truncate-oas-check-problems';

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
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
  ) {}

  async execute(model: CheckOasModel): Promise<OasCheckResultModel> {
    if (isOasCheckContentTooLarge(model.content)) {
      throw new OasCheckValidationError(OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE);
    }

    const { rulesetId, rulesetFilePath } = await this.resolveRuleset(
      model.rulesetId,
    );

    const diagnostics = await this.spectralRunnerPort.lintContent(
      model.content,
      {
        rulesetFilePath,
        attachPositions: false,
      },
    );

    const summary = { error: 0, warn: 0, info: 0 };
    const buckets: Record<'error' | 'warn' | 'info', OasCheckProblemModel[]> = {
      error: [],
      warn: [],
      info: [],
    };
    const sampleCap = OAS_CHECK_PROBLEMS_RETURN_MAX;

    for (const item of diagnostics) {
      if (isApioraCustomLintCode(item.code)) {
        continue;
      }
      if (
        item.severity !== 'error' &&
        item.severity !== 'warn' &&
        item.severity !== 'info'
      ) {
        continue;
      }
      summary[item.severity] += 1;
      if (buckets[item.severity].length < sampleCap) {
        buckets[item.severity].push({
          severity: item.severity,
          code: item.code,
          message: item.message,
          path: item.path || undefined,
          line: item.line,
          column: item.column,
        });
      }
    }

    const totalProblems = summary.error + summary.warn + summary.info;
    const { problems } = truncateOasCheckProblems(
      [...buckets.error, ...buckets.warn, ...buckets.info],
      sampleCap,
    );

    return {
      ok: summary.error === 0,
      summary,
      problems,
      problemsTruncated: totalProblems > problems.length,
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
        this.appConfig.storageRoot,
        ruleset.storageKey,
      ),
    };
  }
}
