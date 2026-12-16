import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  lintOpenApiContentOffThread,
  lintOpenApiContentResultOffThread,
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

/** Prefer file lint (same path as project journey) above this size to avoid workerData clones. */
const LINT_CONTENT_TEMP_FILE_CHARS = 256_000;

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
      options,
    );

    return applyStudioLintPolicy(diagnostics);
  }

  async lintContent(
    content: string,
    options?: SpectralLintContentOptions,
  ): Promise<SpectralDiagnosticModel[]> {
    const attachPositions = options?.attachPositions !== false;

    if (
      !options?.rulesetBundle &&
      content.length >= LINT_CONTENT_TEMP_FILE_CHARS &&
      !attachPositions
    ) {
      const dir = await mkdtemp(join(tmpdir(), 'apiora-oas-lint-'));
      const filePath = join(dir, 'spec.yaml');

      try {
        await writeFile(filePath, content, 'utf8');
        return this.lintFile(filePath, {
          rulesetFilePath: options?.rulesetFilePath,
        });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }

    const diagnostics = await this.runLint(
      async (rulesetRef) =>
        lintOpenApiContentOffThread(content, {
          attachPositions,
          rulesetRef,
        }),
      options,
    );

    return applyStudioLintPolicy(diagnostics);
  }

  async lintContentAnalysis(
    content: string,
    options: SpectralLintContentOptions,
  ) {
    // The same legacy off-thread runner, with quality and pre-filter diagnostics retained.
    let quality: 'complete' | 'degraded' = 'degraded';
    const raw = await this.runLint(async (rulesetRef) => {
      const result = await lintOpenApiContentResultOffThread(content, {
        attachPositions: options.attachPositions !== false,
        rulesetRef,
      });
      quality = result.quality;
      return result.diagnostics;
    }, options);
    return { quality, raw, studio: applyStudioLintPolicy(raw) };
  }

  private async runLint(
    run: (
      rulesetRef:
        | ReturnType<typeof resolveDefaultRulesetRef>
        | { kind: 'file'; path: string }
        | { kind: 'bundle'; path: string; hash: string },
    ) => Promise<SpectralDiagnosticModel[]>,
    options?: SpectralLintFileOptions,
  ): Promise<SpectralDiagnosticModel[]> {
    if (options?.rulesetBundle) {
      const dir = await mkdtemp(join(tmpdir(), 'apiora-ruleset-'));

      try {
        const path = join(dir, `${options.rulesetBundle.hash}.json`);
        await writeFile(path, options.rulesetBundle.bytes, { flag: 'wx' });
        return await run({
          kind: 'bundle',
          path,
          hash: options.rulesetBundle.hash,
        });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }

    const cataloguePath = options?.rulesetFilePath?.trim();

    if (!cataloguePath) {
      await this.rulesetCacheService.ensureReady();
    }

    if (cataloguePath) {
      return run({ kind: 'file', path: cataloguePath });
    }

    return run(resolveDefaultRulesetRef(this.configurationService.rulesetPath));
  }
}
