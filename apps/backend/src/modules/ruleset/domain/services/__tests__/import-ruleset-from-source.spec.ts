import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import {
  importRulesetBundleFromCloneRoot,
  resolveRulesetEntryPathInClone,
} from '@modules/ruleset/domain/services/import-ruleset-from-source';

describe('[UNIT] importRulesetBundleFromCloneRoot', () => {
  it('copies the full clone tree so relative extends resolve', async () => {
    const storageRoot = await mkdtemp(
      join(tmpdir(), 'apiora-ruleset-storage-'),
    );
    const cloneRoot = resolve(
      __dirname,
      '../../../../../../test/support/fixtures/ruleset-bundle',
    );

    try {
      const imported = await importRulesetBundleFromCloneRoot(
        {
          rulesetId: 'bundle-test',
          storageRoot,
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

      expect(imported.storageKey).toBe(
        'catalog/rulesets-global/bundle-test/rulesets/parent-ruleset.yaml',
      );
      expect(imported.content).toContain('sample-rule');
      expect(imported.git.commitSha).toBe('abc123');
      expect(imported.git.entryPath).toBe('rulesets/parent-ruleset.yaml');

      const childPath = join(
        storageRoot,
        'catalog/rulesets-global/bundle-test/rulesets/child-ruleset.yaml',
      );
      await expect(readFile(childPath, 'utf8')).resolves.toContain(
        'spectral:oas',
      );
    } finally {
      await rm(storageRoot, { recursive: true, force: true });
    }
  });

  it('auto-detects a Spectral entry outside rulesets/', async () => {
    const storageRoot = await mkdtemp(
      join(tmpdir(), 'apiora-ruleset-storage-'),
    );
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
          rulesetId: 'auto-detect',
          storageRoot,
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
      expect(imported.storageKey).toBe(
        'catalog/rulesets-global/auto-detect/spectral/ruleset.yml',
      );
      expect(imported.content).toContain('spectral:oas');
    } finally {
      await rm(storageRoot, { recursive: true, force: true });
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
