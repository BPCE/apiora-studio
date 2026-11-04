import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { prepareRulesetBundle } from '@apiora/oas-spectral';
import { mock } from 'jest-mock-extended';

import { SpectralRunnerAdapter } from '@infrastructure/lint/spectral-runner.adapter';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';
import type { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';

const fixture = resolve(
  __dirname,
  '../../../../packages/oas-spectral/fixtures/business-bpce',
);

describe('Legacy Nest Spectral file/content parity (pinned Business BPCE)', () => {
  let directory: string;
  afterAll(async () => {
    if (directory) await rm(directory, { recursive: true, force: true });
  });

  it('preserves Studio diagnostics; only content position enrichment is optional', async () => {
    directory = await mkdtemp(join(tmpdir(), 'apiora-nest-parity-'));
    const yaml = await readFile(join(fixture, 'valid.yaml'), 'utf8');
    const file = join(directory, 'spec.yaml');
    await writeFile(file, yaml, 'utf8');
    const cache = mock<RulesetCacheService>();
    const runner = new SpectralRunnerAdapter(
      mock<ConfigurationService>(),
      cache,
    );
    const rulesetFilePath = join(fixture, 'ruleset.yaml');
    const fromFile = await runner.lintFile(file, { rulesetFilePath });
    const fromContent = await runner.lintContent(yaml, {
      rulesetFilePath,
      attachPositions: false,
    });
    expect(fromFile.length).toBeGreaterThan(0);
    expect(fromFile.some((d) => d.code === 'spectral-ruleset-runtime')).toBe(
      false,
    );
    expect(fromContent).toEqual(fromFile);
    const enriched = await runner.lintContent(yaml, { rulesetFilePath });
    const withoutPositions = (diagnostics: typeof fromFile) =>
      diagnostics.map(({ code, severity, path, message }) => ({
        code,
        severity,
        path,
        message,
      }));
    expect(withoutPositions(enriched)).toEqual(withoutPositions(fromFile));
    expect(
      enriched.some((d) => d.line !== undefined && d.column !== undefined),
    ).toBe(true);
    const bundle = await prepareRulesetBundle(
      resolve(fixture, '../..'),
      'fixtures/business-bpce/ruleset.yaml',
    );
    expect(await runner.lintFile(file, { rulesetBundle: bundle })).toEqual(
      fromFile,
    );
    expect(
      await runner.lintContent(yaml, {
        rulesetBundle: bundle,
        attachPositions: false,
      }),
    ).toEqual(fromFile);
    expect(cache.ensureReady.mock.calls).toHaveLength(0);
  });
});
