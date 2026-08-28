import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';
import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

jest.mock(
  '@modules/ruleset/domain/services/import-ruleset-from-source',
  () => ({
    importRulesetFromSource: jest.fn(() =>
      Promise.resolve({
        storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
        content: 'extends:\n  - spectral:oas\n',
        catalogPrefix: 'catalog/rulesets-global/x',
      }),
    ),
  }),
);

import { importRulesetFromSource } from '@modules/ruleset/domain/services/import-ruleset-from-source';

describe('[UNIT] CreateRulesetUseCase', () => {
  let useCase: CreateRulesetUseCase;
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const configurationService: MockProxy<ConfigurationService> =
    mock<ConfigurationService>();

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(storagePort);
    mockReset(configurationService);
    jest.mocked(importRulesetFromSource).mockClear();
    jest.mocked(importRulesetFromSource).mockResolvedValue({
      storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
      content: 'extends:\n  - spectral:oas\n',
      catalogPrefix: 'catalog/rulesets-global/x',
    });
    configurationService.storageRoot = '/var/storage';
    useCase = new CreateRulesetUseCase(
      rulesetPort,
      storagePort,
      configurationService,
    );
  });

  it('imports YAML from URL then inserts an uploaded catalogue row', async () => {
    rulesetPort.findBySlug.mockResolvedValue(null);
    const created = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Retail API rules',
      slug: 'retail-api-rules',
      description: 'Retail',
      source: 'uploaded' as const,
      isPlatformDefault: false,
      storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
      createdAt: new Date('2026-08-26T10:00:00.000Z'),
      updatedAt: new Date('2026-08-26T10:00:00.000Z'),
    };
    rulesetPort.insert.mockResolvedValue(created);

    const result = await useCase.execute({
      name: 'Retail API rules',
      description: 'Retail',
      sourceUrl:
        'https://raw.githubusercontent.com/org/repo/main/rulesets/main-ruleset.yaml',
    });

    expect(importRulesetFromSource).toHaveBeenCalledWith({
      rulesetId: expect.any(String),
      storageRoot: '/var/storage',
      sourceUrl:
        'https://raw.githubusercontent.com/org/repo/main/rulesets/main-ruleset.yaml',
      ref: undefined,
    });
    expect(rulesetPort.insert.mock.calls[0][0]).toMatchObject({
      name: 'Retail API rules',
      slug: 'retail-api-rules',
      source: 'uploaded',
      isPlatformDefault: false,
      storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
    });
    expect(result.content).toContain('spectral:oas');
  });
});
