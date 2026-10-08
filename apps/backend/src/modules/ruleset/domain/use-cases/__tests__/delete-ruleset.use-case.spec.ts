import { mock, mockReset } from 'jest-mock-extended';

import type { ActiveRulesetUsagePort } from '@shared/ports/active-ruleset-usage.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { MockProxy } from 'jest-mock-extended';

import {
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { DeleteRulesetUseCase } from '@modules/ruleset/domain/use-cases/delete-ruleset.use-case';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

describe('[UNIT] DeleteRulesetUseCase', () => {
  let useCase: DeleteRulesetUseCase;
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const activeRulesetUsagePort: MockProxy<ActiveRulesetUsagePort> =
    mock<ActiveRulesetUsagePort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();

  const uploaded = {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Retail',
    slug: 'retail',
    description: '',
    source: 'uploaded' as const,
    isPlatformDefault: false,
    storageKey: 'catalog/rulesets-global/111/ruleset.yaml',
    git: null,
    createdAt: new Date('2026-08-26T10:00:00.000Z'),
    updatedAt: new Date('2026-08-26T10:00:00.000Z'),
  };

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(activeRulesetUsagePort);
    mockReset(storagePort);
    useCase = new DeleteRulesetUseCase(
      rulesetPort,
      activeRulesetUsagePort,
      storagePort,
    );
  });

  it('rejects deleting the platform default', async () => {
    rulesetPort.findById.mockResolvedValue({
      ...uploaded,
      isPlatformDefault: true,
      source: 'builtin',
    });

    await expect(useCase.execute(uploaded.id)).rejects.toBeInstanceOf(
      RulesetValidationError,
    );
    expect(rulesetPort.deleteById.mock.calls).toHaveLength(0);
  });

  it('rejects deleting any builtin ruleset', async () => {
    rulesetPort.findById.mockResolvedValue({
      ...uploaded,
      name: 'Universal',
      slug: 'bpce-universal',
      source: 'builtin',
      isPlatformDefault: false,
    });

    await expect(useCase.execute(uploaded.id)).rejects.toBeInstanceOf(
      RulesetValidationError,
    );
    expect(rulesetPort.deleteById.mock.calls).toHaveLength(0);
  });

  it('rejects deleting a ruleset still selected by projects', async () => {
    rulesetPort.findById.mockResolvedValue(uploaded);
    activeRulesetUsagePort.listProjectsUsing.mockResolvedValue([
      { id: 'p-1', title: 'Retail API' },
      { id: 'p-2', title: 'Partner API' },
    ]);

    await expect(useCase.execute(uploaded.id)).rejects.toMatchObject({
      name: 'RulesetConflictError',
      message:
        'Ruleset is still selected by project "Retail API" and 1 more project',
    });
    expect(rulesetPort.deleteById.mock.calls).toHaveLength(0);
  });

  it('deletes catalogue row and storage file', async () => {
    rulesetPort.findById.mockResolvedValue(uploaded);
    activeRulesetUsagePort.listProjectsUsing.mockResolvedValue([]);
    rulesetPort.deleteById.mockResolvedValue(true);
    storagePort.deletePrefix.mockResolvedValue(undefined);

    await useCase.execute(uploaded.id);

    expect(rulesetPort.deleteById.mock.calls).toEqual([[uploaded.id]]);
    expect(storagePort.deletePrefix.mock.calls).toEqual([
      [`catalog/rulesets-global/${uploaded.id}`],
    ]);
  });

  it('throws when the ruleset is missing', async () => {
    rulesetPort.findById.mockResolvedValue(null);

    await expect(useCase.execute(uploaded.id)).rejects.toBeInstanceOf(
      RulesetNotFoundError,
    );
  });
});
