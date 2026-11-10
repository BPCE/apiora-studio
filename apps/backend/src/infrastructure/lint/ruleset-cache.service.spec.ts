import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_ENTRY_FILES,
} from '@apiora/contracts';
import { mock } from 'jest-mock-extended';

import { RulesetCacheService } from './ruleset-cache.service';

import type { ConfigurationService } from '../config/configuration.service';

describe('Production ruleset cache initialization', () => {
  it('refuses a mutable remote ref without a provisioned cache', async () => {
    const root = await mkdtemp(join(tmpdir(), 'apiora-prod-cache-'));
    const previous = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const config = mock<ConfigurationService>({
        rulesetSource: {
          kind: 'repo',
          repoUrl: 'https://invalid.example/rules.git',
          ref: 'main',
        },
        rulesetCacheDir: root,
      });
      await expect(
        new RulesetCacheService(config).ensureReady(),
      ).rejects.toThrow('pinned Git commit');
      await writeFile(join(root, 'apiora-default-ruleset.yaml'), 'rules: {}\n');
      await expect(
        new RulesetCacheService(config).ensureReady(),
      ).rejects.toThrow('complete provisioned local cache');
      await mkdir(join(root, 'rulesets'));
      for (const entry of PLATFORM_RULESET_ENTRY_FILES)
        await writeFile(join(root, 'rulesets', entry), 'rules: {}\n');
      await writeFile(join(root, 'apiora-needs-ruleset.yaml'), 'rules: {}\n');
      await writeFile(
        join(root, 'manifest.json'),
        JSON.stringify({
          repoUrl: 'https://invalid.example/rules.git',
          ref: 'main',
          defaultEntryFile: PLATFORM_DEFAULT_PRESET.entryFile,
          commitSha: 'a'.repeat(40),
          syncedAt: new Date().toISOString(),
        }),
      );
      await expect(
        new RulesetCacheService(config).ensureReady(),
      ).resolves.toBeUndefined();
      for (const missing of [
        ...PLATFORM_RULESET_ENTRY_FILES.map((entry) => `rulesets/${entry}`),
        'apiora-needs-ruleset.yaml',
        'manifest.json',
      ]) {
        const path = join(root, missing);
        const original = await readFile(path);
        await rm(path);
        await expect(
          new RulesetCacheService(config).ensureReady(),
        ).rejects.toThrow('complete provisioned local cache');
        await writeFile(path, original);
      }
    } finally {
      process.env.NODE_ENV = previous;
      await rm(root, { recursive: true, force: true });
    }
  });
});
