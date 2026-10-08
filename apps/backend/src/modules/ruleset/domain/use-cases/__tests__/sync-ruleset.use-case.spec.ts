import { mock, mockReset } from 'jest-mock-extended';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { MockProxy } from 'jest-mock-extended';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';
import { SyncRulesetUseCase } from '@modules/ruleset/domain/use-cases/sync-ruleset.use-case';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

const mockFinalizeStorage = jest.fn(() => Promise.resolve());
const mockRollbackStorage = jest.fn(() => Promise.resolve());

jest.mock('@modules/ruleset/domain/helpers/import-ruleset-from-source', () => ({
  importRulesetFromGit: jest.fn(() =>
    Promise.resolve({
      storageKey: 'catalog/rulesets-global/ruleset-id/.spectral.yml',
      content: 'extends:\n  - spectral:oas\n',
      finalizeStorage: mockFinalizeStorage,
      rollbackStorage: mockRollbackStorage,
      git: {
        repoUrl: 'https://git.example.com/org/rules.git',
        ref: 'main',
        entryPath: '.spectral.yml',
        commitSha: 'new-sha',
        syncedAt: new Date('2026-09-07T10:00:00.000Z'),
      },
    }),
  ),
}));

import { importRulesetFromGit } from '@modules/ruleset/domain/helpers/import-ruleset-from-source';

const existingRuleset = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Private API rules',
  slug: 'private-api-rules',
  description: '',
  source: 'uploaded' as const,
  isPlatformDefault: false,
  storageKey: 'catalog/rulesets-global/ruleset-id/.spectral.yml',
  git: {
    repoUrl: 'https://git.example.com/org/rules.git',
    ref: 'main',
    entryPath: '.spectral.yml',
    commitSha: 'old-sha',
    syncedAt: '2026-09-06T10:00:00.000Z',
  },
  createdAt: new Date('2026-09-06T10:00:00.000Z'),
  updatedAt: new Date('2026-09-06T10:00:00.000Z'),
};

describe('[UNIT] SyncRulesetUseCase', () => {
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const appConfig: MockProxy<AppConfigPort> = mock<AppConfigPort>();
  let useCase: SyncRulesetUseCase;

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(appConfig);
    mockFinalizeStorage.mockClear();
    mockRollbackStorage.mockClear();
    jest.mocked(importRulesetFromGit).mockClear();
    Object.defineProperty(appConfig, 'storageRoot', {
      configurable: true,
      value: '/var/storage',
    });
    rulesetPort.findById.mockResolvedValue(existingRuleset);
    rulesetPort.update.mockResolvedValue({
      ...existingRuleset,
      git: {
        ...existingRuleset.git,
        commitSha: 'new-sha',
        syncedAt: '2026-09-07T10:00:00.000Z',
      },
    });
    useCase = new SyncRulesetUseCase(rulesetPort, appConfig);
  });

  it('rejects syncing a builtin ruleset', async () => {
    rulesetPort.findById.mockResolvedValue({
      ...existingRuleset,
      source: 'builtin',
      isPlatformDefault: false,
      slug: 'bpce-universal',
    });

    await expect(useCase.execute(existingRuleset.id)).rejects.toBeInstanceOf(
      RulesetValidationError,
    );
    expect(importRulesetFromGit).not.toHaveBeenCalled();
    expect(rulesetPort.update.mock.calls).toHaveLength(0);
  });

  it('uses a private token for the clone without adding it to persistence', async () => {
    await useCase.execute(existingRuleset.id, { gitToken: 'read-token' });

    expect(importRulesetFromGit).toHaveBeenCalledWith({
      rulesetId: existingRuleset.id,
      storageRoot: '/var/storage',
      git: {
        repoUrl: 'https://git.example.com/org/rules.git',
        ref: 'main',
        entryPath: '.spectral.yml',
      },
      gitToken: 'read-token',
    });
    expect(rulesetPort.update.mock.calls[0][1]).not.toHaveProperty('gitToken');
    expect(rulesetPort.update.mock.calls[0][1].git).not.toHaveProperty(
      'gitToken',
    );
    expect(mockFinalizeStorage).toHaveBeenCalled();
    expect(mockRollbackStorage).not.toHaveBeenCalled();
  });

  it('restores the previous catalogue when database update fails', async () => {
    rulesetPort.update.mockRejectedValue(new Error('database unavailable'));

    await expect(
      useCase.execute(existingRuleset.id, { gitToken: 'read-token' }),
    ).rejects.toThrow('database unavailable');

    expect(mockRollbackStorage).toHaveBeenCalled();
    expect(mockFinalizeStorage).not.toHaveBeenCalled();
  });

  it('rejects rulesets without a Git source before importing', async () => {
    rulesetPort.findById.mockResolvedValue({
      ...existingRuleset,
      git: null,
    });

    await expect(useCase.execute(existingRuleset.id)).rejects.toThrow(
      'This ruleset has no Git repository to sync',
    );
    expect(importRulesetFromGit).not.toHaveBeenCalled();
  });
});
