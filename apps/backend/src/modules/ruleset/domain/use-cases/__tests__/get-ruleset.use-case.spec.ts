import { mock } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';

import { RulesetNotFoundError } from '../../errors/ruleset.error';
import { GetRulesetUseCase } from '../get-ruleset.use-case';

import type { RulesetModel } from '../../models/ruleset.model';
import type { RulesetPort } from '../../ports/ruleset.port';
import type {
  RulesetBundlePort,
  RulesetVersionPort,
} from '../../ports/ruleset-version.port';

describe('GetRulesetUseCase', () => {
  const ruleset = mock<RulesetModel>({
    id: 'ruleset',
    storageKey: 'entry.yaml',
  });
  const port = mock<RulesetPort>();
  const storage = mock<StoragePort>();
  const versions = mock<RulesetVersionPort>();
  const bundles = mock<RulesetBundlePort>();
  const useCase = new GetRulesetUseCase(port, storage, versions, bundles);

  beforeEach(() => {
    jest.resetAllMocks();
    port.findById.mockResolvedValue(ruleset);
    versions.activeForRuleset.mockResolvedValue(null);
  });

  it('reads the local source for an unpromoted import', async () => {
    storage.readText.mockResolvedValue('rules: {}');
    expect(await useCase.execute(ruleset.id)).toMatchObject({
      content: 'rules: {}',
      activeVersionId: null,
    });
    expect(storage.readText.mock.calls).toEqual([[ruleset.storageKey]]);
    expect(bundles.read.mock.calls).toHaveLength(0);
  });

  it('does not mask an unavailable or corrupt active bundle with mutable local content', async () => {
    versions.activeForRuleset.mockResolvedValue({ id: 'active' } as never);
    bundles.read.mockRejectedValue(new Error('Corrupt bundle'));
    await expect(useCase.execute(ruleset.id)).rejects.toThrow('Corrupt bundle');
    expect(storage.readText.mock.calls).toHaveLength(0);
  });

  it('refuses an unknown ruleset before accessing storage', async () => {
    port.findById.mockResolvedValue(null);
    await expect(useCase.execute('unknown')).rejects.toBeInstanceOf(
      RulesetNotFoundError,
    );
    expect(storage.readText.mock.calls).toHaveLength(0);
    expect(bundles.read.mock.calls).toHaveLength(0);
  });
});
