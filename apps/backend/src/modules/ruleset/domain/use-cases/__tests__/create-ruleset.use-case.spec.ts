import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

jest.mock(
  '@modules/ruleset/domain/services/fetch-ruleset-yaml-from-source',
  () => ({
    fetchRulesetYamlFromSource: jest.fn(() =>
      Promise.resolve('extends:\n  - spectral:oas\n'),
    ),
  }),
);

import { fetchRulesetYamlFromSource } from '@modules/ruleset/domain/services/fetch-ruleset-yaml-from-source';

describe('[UNIT] CreateRulesetUseCase', () => {
  let useCase: CreateRulesetUseCase;
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(storagePort);
    jest.mocked(fetchRulesetYamlFromSource).mockClear();
    jest
      .mocked(fetchRulesetYamlFromSource)
      .mockResolvedValue('extends:\n  - spectral:oas\n');
    useCase = new CreateRulesetUseCase(rulesetPort, storagePort);
  });

  it('imports YAML from URL then inserts an uploaded catalogue row', async () => {
    rulesetPort.findBySlug.mockResolvedValue(null);
    storagePort.writeText.mockResolvedValue(undefined);
    const created = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Retail API rules',
      slug: 'retail-api-rules',
      description: 'Retail',
      source: 'uploaded' as const,
      isPlatformDefault: false,
      storageKey: 'catalog/rulesets-global/x/ruleset.yaml',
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

    expect(fetchRulesetYamlFromSource).toHaveBeenCalledWith({
      sourceUrl:
        'https://raw.githubusercontent.com/org/repo/main/rulesets/main-ruleset.yaml',
      ref: undefined,
    });
    expect(storagePort.writeText.mock.calls).toHaveLength(1);
    expect(storagePort.writeText.mock.calls[0][1]).toContain('spectral:oas');
    expect(rulesetPort.insert.mock.calls[0][0]).toMatchObject({
      name: 'Retail API rules',
      slug: 'retail-api-rules',
      source: 'uploaded',
      isPlatformDefault: false,
    });
    expect(result.content).toContain('spectral:oas');
  });
});
