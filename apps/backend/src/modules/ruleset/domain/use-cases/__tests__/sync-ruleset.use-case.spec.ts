import { mock } from 'jest-mock-extended';

import { SyncRulesetUseCase } from '../sync-ruleset.use-case';

import type { RulesetCatalogueService } from '../../services/ruleset-catalogue.service';

describe('[UNIT] SyncRulesetUseCase', () => {
  it('delegates candidate creation without invoking promotion', async () => {
    const catalogue = mock<RulesetCatalogueService>();
    const useCase = new SyncRulesetUseCase(catalogue);
    await useCase.execute('ruleset-id', { gitToken: 'transient-read-token' });
    expect(catalogue.sync.mock.calls).toEqual([
      ['ruleset-id', 'transient-read-token'],
    ]);
    expect(catalogue.promote.mock.calls).toHaveLength(0);
  });

  it('propagates storage errors without hiding the failed synchronization', async () => {
    const catalogue = mock<RulesetCatalogueService>();
    catalogue.sync.mockRejectedValue(new Error('S3 unavailable'));
    await expect(
      new SyncRulesetUseCase(catalogue).execute('ruleset-id'),
    ).rejects.toThrow('S3 unavailable');
  });
});
