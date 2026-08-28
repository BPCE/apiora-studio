import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolve } from 'node:path';

import { importRulesetBundleFromCloneRoot } from '@modules/ruleset/domain/services/import-ruleset-from-source';

describe('[UNIT] importRulesetBundleFromCloneRoot', () => {
  it('copies the rulesets tree so relative extends resolve', async () => {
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
          sourceUrl: 'ignored',
        },
        cloneRoot,
        'parent-ruleset.yaml',
      );

      expect(imported.storageKey).toBe(
        'catalog/rulesets-global/bundle-test/rulesets/parent-ruleset.yaml',
      );
      expect(imported.content).toContain('sample-rule');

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
});
