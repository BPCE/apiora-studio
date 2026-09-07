import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { CreateRulesetUseCase } from '@modules/ruleset/domain/use-cases/create-ruleset.use-case';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

const mockFinalizeStorage = jest.fn(() => Promise.resolve());
const mockRollbackStorage = jest.fn(() => Promise.resolve());

jest.mock(
  '@modules/ruleset/domain/services/import-ruleset-from-source',
  () => ({
    importRulesetFromGit: jest.fn(() =>
      Promise.resolve({
        storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
        content: 'extends:\n  - spectral:oas\n',
        finalizeStorage: mockFinalizeStorage,
        rollbackStorage: mockRollbackStorage,
        git: {
          repoUrl: 'https://github.com/org/repo.git',
          ref: 'main',
          entryPath: 'rulesets/main-ruleset.yaml',
          commitSha: 'abc123',
          syncedAt: new Date('2026-08-31T10:00:00.000Z'),
        },
      }),
    ),
  }),
);

jest.mock(
  '@modules/ruleset/domain/services/resolve-ruleset-git-source',
  () => ({
    resolveRulesetGitSource: jest.fn(() => ({
      repoUrl: 'https://github.com/org/repo.git',
      ref: 'main',
      entryPath: 'rulesets/main-ruleset.yaml',
    })),
  }),
);

import { importRulesetFromGit } from '@modules/ruleset/domain/services/import-ruleset-from-source';
import { resolveRulesetGitSource } from '@modules/ruleset/domain/services/resolve-ruleset-git-source';

describe('[UNIT] CreateRulesetUseCase', () => {
  let useCase: CreateRulesetUseCase;
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const configurationService: MockProxy<ConfigurationService> =
    mock<ConfigurationService>();

  beforeEach(() => {
    mockReset(rulesetPort);
    mockReset(configurationService);
    mockFinalizeStorage.mockClear();
    mockRollbackStorage.mockClear();
    jest.mocked(importRulesetFromGit).mockClear();
    jest.mocked(resolveRulesetGitSource).mockReturnValue({
      repoUrl: 'https://github.com/org/repo.git',
      ref: 'main',
      entryPath: 'rulesets/main-ruleset.yaml',
    });
    Object.defineProperty(configurationService, 'storageRoot', {
      value: '/var/storage',
    });
    useCase = new CreateRulesetUseCase(rulesetPort, configurationService);
  });

  it('imports from Git source then inserts an uploaded catalogue row', async () => {
    rulesetPort.findBySlug.mockResolvedValue(null);
    const created = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Retail API rules',
      slug: 'retail-api-rules',
      description: 'Retail',
      source: 'uploaded' as const,
      isPlatformDefault: false,
      storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
      git: {
        repoUrl: 'https://github.com/org/repo.git',
        ref: 'main',
        entryPath: 'rulesets/main-ruleset.yaml',
        commitSha: 'abc123',
        syncedAt: '2026-08-31T10:00:00.000Z',
      },
      createdAt: new Date('2026-08-26T10:00:00.000Z'),
      updatedAt: new Date('2026-08-26T10:00:00.000Z'),
    };
    rulesetPort.insert.mockResolvedValue(created);

    const result = await useCase.execute({
      name: 'Retail API rules',
      description: 'Retail',
      repoUrl: 'https://github.com/org/repo.git',
      ref: 'main',
      entryPath: 'rulesets/main-ruleset.yaml',
    });

    expect(resolveRulesetGitSource).toHaveBeenCalled();
    expect(importRulesetFromGit).toHaveBeenCalledWith({
      rulesetId: expect.any(String),
      storageRoot: '/var/storage',
      git: {
        repoUrl: 'https://github.com/org/repo.git',
        ref: 'main',
        entryPath: 'rulesets/main-ruleset.yaml',
      },
      gitToken: undefined,
    });
    expect(rulesetPort.insert.mock.calls[0][0]).toMatchObject({
      name: 'Retail API rules',
      slug: 'retail-api-rules',
      source: 'uploaded',
      git: {
        repoUrl: 'https://github.com/org/repo.git',
        ref: 'main',
        entryPath: 'rulesets/main-ruleset.yaml',
        commitSha: 'abc123',
      },
    });
    expect(result.content).toContain('spectral:oas');
    expect(mockFinalizeStorage).toHaveBeenCalled();
    expect(mockRollbackStorage).not.toHaveBeenCalled();
  });

  it('passes a private token to the clone without persisting it', async () => {
    rulesetPort.findBySlug.mockResolvedValue(null);
    rulesetPort.insert.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Private API rules',
      slug: 'private-api-rules',
      description: '',
      source: 'uploaded',
      isPlatformDefault: false,
      storageKey: 'catalog/rulesets-global/x/rulesets/main-ruleset.yaml',
      git: {
        repoUrl: 'https://github.com/org/repo.git',
        ref: 'main',
        entryPath: 'rulesets/main-ruleset.yaml',
        commitSha: 'abc123',
        syncedAt: '2026-08-31T10:00:00.000Z',
      },
      createdAt: new Date('2026-08-31T10:00:00.000Z'),
      updatedAt: new Date('2026-08-31T10:00:00.000Z'),
    });

    await useCase.execute({
      name: 'Private API rules',
      repoUrl: 'https://github.com/org/repo.git',
      gitToken: 'read-token',
    });

    expect(importRulesetFromGit).toHaveBeenCalledWith(
      expect.objectContaining({ gitToken: 'read-token' }),
    );
    expect(rulesetPort.insert.mock.calls[0][0]).not.toHaveProperty('gitToken');
    expect(rulesetPort.insert.mock.calls[0][0].git).not.toHaveProperty(
      'gitToken',
    );
  });

  it('restores catalogue storage when database insertion fails', async () => {
    rulesetPort.findBySlug.mockResolvedValue(null);
    rulesetPort.insert.mockRejectedValue(new Error('database unavailable'));

    await expect(
      useCase.execute({
        name: 'Private API rules',
        repoUrl: 'https://github.com/org/repo.git',
        gitToken: 'read-token',
      }),
    ).rejects.toThrow('database unavailable');

    expect(mockRollbackStorage).toHaveBeenCalled();
    expect(mockFinalizeStorage).not.toHaveBeenCalled();
  });
});
