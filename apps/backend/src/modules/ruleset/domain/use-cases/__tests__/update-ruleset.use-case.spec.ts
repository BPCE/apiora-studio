import { mock, mockReset } from 'jest-mock-extended';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { MockProxy } from 'jest-mock-extended';

import { RulesetValidationError } from '@modules/ruleset/domain/errors/ruleset.error';
import { UpdateRulesetUseCase } from '@modules/ruleset/domain/use-cases/update-ruleset.use-case';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

const mockFinalizeStorage = jest.fn(() => Promise.resolve());
const mockRollbackStorage = jest.fn(() => Promise.resolve());

jest.mock('@modules/ruleset/domain/helpers/import-ruleset-from-source', () => ({
  importRulesetFromGit: jest.fn(() =>
    Promise.resolve({
      storageKey: 'catalog/rulesets-global/ruleset-id/new-ruleset.yml',
      content: 'rules:\n  operation-operationId: error\n',
      finalizeStorage: mockFinalizeStorage,
      rollbackStorage: mockRollbackStorage,
      git: {
        repoUrl: 'https://git.example.com/org/new-rules.git',
        ref: 'develop',
        entryPath: 'new-ruleset.yml',
        commitSha: 'new-sha',
        syncedAt: new Date('2026-09-07T10:00:00.000Z'),
      },
    }),
  ),
}));

jest.mock('@modules/ruleset/domain/helpers/resolve-ruleset-git-source', () => ({
  resolveRulesetGitSource: jest.fn((input) => ({
    repoUrl: input.repoUrl,
    ref: input.ref ?? 'main',
    ...(input.entryPath ? { entryPath: input.entryPath } : {}),
  })),
}));

import { importRulesetFromGit } from '@modules/ruleset/domain/helpers/import-ruleset-from-source';

const existingRuleset = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'API rules',
  slug: 'api-rules',
  description: 'Initial description',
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

describe('[UNIT] UpdateRulesetUseCase', () => {
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const appConfig: MockProxy<AppConfigPort> = mock<AppConfigPort>();
  let useCase: UpdateRulesetUseCase;

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(storagePort);
    mockReset(appConfig);
    mockFinalizeStorage.mockClear();
    mockRollbackStorage.mockClear();
    jest.mocked(importRulesetFromGit).mockClear();
    Object.defineProperty(appConfig, 'storageRoot', {
      configurable: true,
      value: '/var/storage',
    });
    rulesetPort.findById.mockResolvedValue(existingRuleset);
    rulesetPort.findBySlug.mockResolvedValue(null);
    rulesetPort.update.mockImplementation((_id, input) =>
      Promise.resolve({
        ...existingRuleset,
        name: input.name ?? existingRuleset.name,
        description: input.description ?? existingRuleset.description,
        storageKey: input.storageKey ?? existingRuleset.storageKey,
      }),
    );
    storagePort.readText.mockResolvedValue('extends:\n  - spectral:oas\n');
    useCase = new UpdateRulesetUseCase(rulesetPort, storagePort, appConfig);
  });

  it('rejects updating a builtin ruleset', async () => {
    rulesetPort.findById.mockResolvedValue({
      ...existingRuleset,
      source: 'builtin',
      isPlatformDefault: true,
      slug: 'bpce-business-api',
    });

    await expect(
      useCase.execute(existingRuleset.id, { name: 'Renamed' }),
    ).rejects.toBeInstanceOf(RulesetValidationError);
    expect(rulesetPort.update.mock.calls).toHaveLength(0);
    expect(importRulesetFromGit).not.toHaveBeenCalled();
  });

  it('updates metadata without cloning Git again', async () => {
    const result = await useCase.execute(existingRuleset.id, {
      name: 'Renamed rules',
      description: 'Metadata only',
    });

    expect(importRulesetFromGit).not.toHaveBeenCalled();
    expect(rulesetPort.update.mock.calls[0]).toEqual([
      existingRuleset.id,
      expect.objectContaining({
        name: 'Renamed rules',
        description: 'Metadata only',
        storageKey: undefined,
        git: undefined,
      }),
    ]);
    expect(storagePort.readText.mock.calls[0]).toEqual([
      existingRuleset.storageKey,
    ]);
    expect(result.content).toContain('spectral:oas');
  });

  it('re-imports changed Git fields with an ephemeral token', async () => {
    await useCase.execute(existingRuleset.id, {
      repoUrl: 'https://git.example.com/org/new-rules.git',
      ref: 'develop',
      entryPath: 'new-ruleset.yml',
      gitToken: 'read-token',
    });

    expect(importRulesetFromGit).toHaveBeenCalledWith(
      expect.objectContaining({ gitToken: 'read-token' }),
    );
    expect(rulesetPort.update.mock.calls[0][1]).not.toHaveProperty('gitToken');
    expect(rulesetPort.update.mock.calls[0][1].git).not.toHaveProperty(
      'gitToken',
    );
    expect(mockFinalizeStorage).toHaveBeenCalled();
    expect(mockRollbackStorage).not.toHaveBeenCalled();
  });

  it('restores entry-path auto-detection when entryPath is cleared', async () => {
    await useCase.execute(existingRuleset.id, {
      repoUrl: existingRuleset.git.repoUrl,
      entryPath: null,
    });

    expect(importRulesetFromGit).toHaveBeenCalledWith(
      expect.objectContaining({
        git: {
          repoUrl: existingRuleset.git.repoUrl,
          ref: existingRuleset.git.ref,
        },
      }),
    );
  });

  it('restores the previous catalogue when database update fails', async () => {
    rulesetPort.update.mockRejectedValue(new Error('database unavailable'));

    await expect(
      useCase.execute(existingRuleset.id, {
        repoUrl: 'https://git.example.com/org/new-rules.git',
      }),
    ).rejects.toThrow('database unavailable');

    expect(mockRollbackStorage).toHaveBeenCalled();
    expect(mockFinalizeStorage).not.toHaveBeenCalled();
  });
});
