import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  rm,
  symlink,
  truncate,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { mock, mockClear } from 'jest-mock-extended';

import type { StoragePort } from '@shared/ports/storage.port';

import {
  importRulesetBundleFromCloneRoot,
  MAX_RULESET_REPOSITORY_BYTES,
  resolveRulesetEntryPathInClone,
} from '@modules/ruleset/domain/helpers/import-ruleset-from-source';

const RULESET_ID = randomUUID();

describe('[UNIT] importRulesetBundleFromCloneRoot', () => {
  const storage = mock<StoragePort>();
  beforeEach(() => mockClear(storage));
  it('copies the full clone tree so relative extends resolve', async () => {
    const cloneRoot = resolve(
      __dirname,
      '../../../../../../test/support/fixtures/ruleset-bundle',
    );

    const imported = await importRulesetBundleFromCloneRoot(
      {
        rulesetId: RULESET_ID,
        storage,
        git: {
          repoUrl: 'https://example.com/rulesets.git',
          ref: 'main',
          entryPath: 'rulesets/parent-ruleset.yaml',
        },
      },
      cloneRoot,
      'abc123',
      new Date('2026-08-31T10:00:00.000Z'),
    );

    expect(imported.storageKey).toMatch(
      /\/sources\/[^/]+\/rulesets\/parent-ruleset.yaml$/,
    );
    expect(imported.content).toContain('sample-rule');
    expect(imported.git.commitSha).toBe('abc123');
    expect(imported.git.entryPath).toBe('rulesets/parent-ruleset.yaml');

    expect(storage.writeDirectory.mock.calls).toEqual([
      [
        imported.storageKey.slice(0, -'/rulesets/parent-ruleset.yaml'.length),
        cloneRoot,
      ],
    ]);
  });

  it('auto-detects a Spectral entry outside rulesets/', async () => {
    const cloneRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-clone-'));

    try {
      await mkdir(join(cloneRoot, 'spectral'), { recursive: true });
      await writeFile(
        join(cloneRoot, 'spectral', 'ruleset.yml'),
        'extends:\n  - spectral:oas\nrules: {}\n',
        'utf8',
      );

      const imported = await importRulesetBundleFromCloneRoot(
        {
          rulesetId: RULESET_ID,
          storage,
          git: {
            repoUrl: 'https://example.com/openapi.git',
            ref: 'main',
          },
        },
        cloneRoot,
        'deadbeef',
        new Date('2026-08-31T10:00:00.000Z'),
      );

      expect(imported.git.entryPath).toBe('spectral/ruleset.yml');
      expect(imported.storageKey).toMatch(
        /\/sources\/[^/]+\/spectral\/ruleset.yml$/,
      );
      expect(imported.content).toContain('spectral:oas');
    } finally {
      await rm(cloneRoot, { recursive: true, force: true });
    }
  });

  it('rejects symbolic links and oversized repositories before copying', async () => {
    const cloneRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-clone-'));

    try {
      await writeFile(join(cloneRoot, '.spectral.yml'), 'rules: {}\n');
      await symlink('/etc/passwd', join(cloneRoot, 'external-secret'));

      await expect(
        importRulesetBundleFromCloneRoot(
          {
            rulesetId: RULESET_ID,
            storage,
            git: {
              repoUrl: 'https://example.com/rulesets.git',
              ref: 'main',
            },
          },
          cloneRoot,
          'abc123',
          new Date('2026-09-07T10:00:00.000Z'),
        ),
      ).rejects.toThrow('unsupported symbolic link');

      await rm(join(cloneRoot, 'external-secret'));
      await writeFile(join(cloneRoot, 'oversized.bin'), '');
      await truncate(
        join(cloneRoot, 'oversized.bin'),
        MAX_RULESET_REPOSITORY_BYTES + 1,
      );

      await expect(
        importRulesetBundleFromCloneRoot(
          {
            rulesetId: RULESET_ID,
            storage,
            git: {
              repoUrl: 'https://example.com/rulesets.git',
              ref: 'main',
            },
          },
          cloneRoot,
          'abc123',
          new Date('2026-09-07T10:00:00.000Z'),
        ),
      ).rejects.toThrow('50 MB size limit');
      expect(storage.writeDirectory.mock.calls).toHaveLength(0);
    } finally {
      await rm(cloneRoot, { recursive: true, force: true });
    }
  });
});

describe('[UNIT] resolveRulesetEntryPathInClone', () => {
  it('prefers an explicit entry path', async () => {
    const cloneRoot = resolve(
      __dirname,
      '../../../../../../test/support/fixtures/ruleset-bundle',
    );
    await expect(
      resolveRulesetEntryPathInClone(cloneRoot, 'rulesets/parent-ruleset.yaml'),
    ).resolves.toBe('rulesets/parent-ruleset.yaml');
  });

  it('recursively detects one unusually named ruleset', async () => {
    const cloneRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-clone-'));

    try {
      await mkdir(join(cloneRoot, 'config', 'lint'), { recursive: true });
      await writeFile(
        join(cloneRoot, 'config', 'lint', 'company-spectral.yaml'),
        'extends:\n  - spectral:oas\nrules: {}\n',
        'utf8',
      );

      await expect(resolveRulesetEntryPathInClone(cloneRoot)).resolves.toBe(
        'config/lint/company-spectral.yaml',
      );
    } finally {
      await rm(cloneRoot, { recursive: true, force: true });
    }
  });

  it('lists recursively detected entries when auto-detection is ambiguous', async () => {
    const cloneRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-clone-'));

    try {
      await mkdir(join(cloneRoot, 'config'), { recursive: true });
      await writeFile(
        join(cloneRoot, 'config', 'api-ruleset.yml'),
        'rules: {}\n',
        'utf8',
      );
      await writeFile(
        join(cloneRoot, 'custom-spectral.js'),
        'export default { rules: {} };\n',
        'utf8',
      );

      await expect(resolveRulesetEntryPathInClone(cloneRoot)).rejects.toThrow(
        'Multiple Spectral ruleset entry files were detected: config/api-ruleset.yml, custom-spectral.js. Set entryPath explicitly.',
      );
    } finally {
      await rm(cloneRoot, { recursive: true, force: true });
    }
  });

  it('rejects TypeScript and paths outside the cloned repository', async () => {
    const cloneRoot = await mkdtemp(join(tmpdir(), 'apiora-ruleset-clone-'));

    try {
      await expect(
        resolveRulesetEntryPathInClone(cloneRoot, 'src/ruleset.ts'),
      ).rejects.toThrow('Entry path must reference a YAML or JavaScript file');
      await expect(
        resolveRulesetEntryPathInClone(cloneRoot, '../ruleset.yaml'),
      ).rejects.toThrow('Ruleset entry file not found');
    } finally {
      await rm(cloneRoot, { recursive: true, force: true });
    }
  });
});
