import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { OasCheckRulesetNotFoundError } from '@modules/oas-check/domain/errors/oas-check.error';
import { CheckOasUseCase } from '@modules/oas-check/domain/use-cases/check-oas.use-case';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';
import type { SpectralRunnerPort } from '@infrastructure/lint/spectral-runner.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

describe('[UNIT] CheckOasUseCase', () => {
  let useCase: CheckOasUseCase;
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const spectralRunnerPort: MockProxy<SpectralRunnerPort> =
    mock<SpectralRunnerPort>();
  const configurationService = {
    storageRoot: '/tmp/storage',
  } as ConfigurationService;

  const platformDefault = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Apiora platform default',
    slug: 'apiora-platform-default',
    description: '',
    source: 'builtin' as const,
    isPlatformDefault: true,
    storageKey: 'catalog/rulesets-global/platform/.spectral.yml',
    git: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(spectralRunnerPort);
    useCase = new CheckOasUseCase(
      rulesetPort,
      spectralRunnerPort,
      configurationService,
    );
  });

  it('lints with the platform default ruleset when rulesetId is null', async () => {
    rulesetPort.findPlatformDefault.mockResolvedValue(platformDefault);
    spectralRunnerPort.lintContent.mockResolvedValue([
      {
        severity: 'error',
        code: 'operation-operationId',
        path: '#/paths/~1orders/get',
        message: 'Operation must have operationId.',
        line: 10,
        column: 5,
      },
    ]);

    const result = await useCase.execute({
      content: 'openapi: 3.0.3\n',
      rulesetId: null,
    });

    expect(spectralRunnerPort.lintContent.mock.calls[0]?.[1]).toEqual({
      rulesetFilePath:
        '/tmp/storage/catalog/rulesets-global/platform/.spectral.yml',
      attachPositions: true,
    });
    expect(result.ok).toBe(false);
    expect(result.rulesetId).toBe(platformDefault.id);
    expect(result.summary).toEqual({ error: 1, warn: 0, info: 0 });
    expect(result.problems[0]?.line).toBe(10);
  });

  it('throws when a requested catalogue ruleset is missing', async () => {
    rulesetPort.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        content: 'openapi: 3.0.3\n',
        rulesetId: '22222222-2222-4222-8222-222222222222',
      }),
    ).rejects.toBeInstanceOf(OasCheckRulesetNotFoundError);
    expect(spectralRunnerPort.lintContent.mock.calls).toEqual([]);
  });

  it('drops Apiora needs / journey diagnostics from OAS Check results', async () => {
    rulesetPort.findPlatformDefault.mockResolvedValue(platformDefault);
    spectralRunnerPort.lintContent.mockResolvedValue([
      {
        severity: 'error',
        code: 'operation-operationId',
        path: '#/paths/~1orders/get',
        message: 'Operation must have operationId.',
      },
      {
        severity: 'info',
        code: 'apiora-needs-whos-required',
        path: '#',
        message: 'Whos (who?) global must be provided in x-apiora-needs.',
      },
      {
        severity: 'info',
        code: 'apiora-needs-what-required',
        path: '#',
        message: 'At least one Use case must describe the need.',
      },
    ]);

    const result = await useCase.execute({
      content: 'openapi: 3.0.3\n',
      rulesetId: null,
    });

    expect(result.problems.map((problem) => problem.code)).toEqual([
      'operation-operationId',
    ]);
    expect(result.summary).toEqual({ error: 1, warn: 0, info: 0 });
  });
});
