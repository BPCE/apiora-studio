import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_ENTRY_FILES,
  PLATFORM_RULESET_PRESETS,
} from '@apiora/contracts';
import { mock, mockReset } from 'jest-mock-extended';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { RulesetCachePort } from '@shared/ports/ruleset-cache.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { StorageInitializationLockPort } from '@shared/ports/storage-initialization-lock.port';
import type { MockProxy } from 'jest-mock-extended';

import { SeedPlatformDefaultRulesetService } from '@modules/ruleset/domain/services/seed-platform-default-ruleset.service';

import type { RulesetModel } from '@modules/ruleset/domain/models/ruleset.model';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { RulesetVersionPort } from '../../ports/ruleset-version.port';
import type { RulesetCatalogueService } from '../ruleset-catalogue.service';

describe('[UNIT] SeedPlatformDefaultRulesetService', () => {
  const rulesetPort: MockProxy<RulesetPort> = mock<RulesetPort>();
  const storagePort: MockProxy<StoragePort> = mock<StoragePort>();
  const appConfig: MockProxy<AppConfigPort> = mock<AppConfigPort>();
  const rulesetCache: MockProxy<RulesetCachePort> = mock<RulesetCachePort>();

  const versions = mock<RulesetVersionPort>();
  const catalogue = mock<RulesetCatalogueService>({ versions });
  let cacheDir: string;
  let service: SeedPlatformDefaultRulesetService;

  const legacy: RulesetModel = {
    id: 'b1888c84-d104-4515-8689-9099f69eebbc',
    name: 'Apiora platform default',
    slug: 'apiora-platform-default',
    description: 'Legacy single platform default',
    source: 'builtin',
    isPlatformDefault: true,
    storageKey:
      'catalog/rulesets-global/b1888c84-d104-4515-8689-9099f69eebbc/ruleset.yaml',
    git: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    mockReset(versions);
    mockReset(catalogue);
    versions.activeForRuleset.mockResolvedValue(null);
    mockReset(rulesetPort);
    mockReset(storagePort);
    mockReset(appConfig);
    mockReset(rulesetCache);

    cacheDir = await mkdtemp(join(tmpdir(), 'apiora-seed-cache-'));
    await mkdir(join(cacheDir, 'rulesets'), { recursive: true });
    for (const entryFile of PLATFORM_RULESET_ENTRY_FILES) {
      await writeFile(join(cacheDir, 'rulesets', entryFile), 'rules: {}\n');
    }
    await writeFile(join(cacheDir, 'apiora-needs-ruleset.yaml'), 'rules: {}\n');

    Object.defineProperty(appConfig, 'rulesetPath', {
      value: undefined,
      configurable: true,
    });
    rulesetCache.getOverlayPath.mockReturnValue(
      join(cacheDir, 'apiora-default-ruleset.yaml'),
    );
    const lock = mock<StorageInitializationLockPort>();
    lock.withLock.mockImplementation((_key, work) => work());

    service = new SeedPlatformDefaultRulesetService(
      rulesetPort,
      storagePort,
      appConfig,
      rulesetCache,
      catalogue,
      lock,
    );
  });

  afterEach(async () => {
    await rm(cacheDir, { recursive: true, force: true });
  });

  it('migrates apiora-platform-default instead of inserting a second platform default', async () => {
    const migrated: RulesetModel = {
      ...legacy,
      name: PLATFORM_DEFAULT_PRESET.name,
      slug: PLATFORM_DEFAULT_PRESET.slug,
      description: PLATFORM_DEFAULT_PRESET.description,
    };

    rulesetPort.findBySlug.mockImplementation((slug) => {
      if (slug === 'apiora-platform-default') {
        return Promise.resolve(legacy);
      }
      return Promise.resolve(null);
    });
    rulesetPort.update.mockResolvedValue(migrated);
    rulesetPort.insert.mockImplementation((model) =>
      Promise.resolve({
        ...model,
        git: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    await service.onModuleInit();

    expect(rulesetPort.update.mock.calls).toContainEqual([
      legacy.id,
      {
        name: PLATFORM_DEFAULT_PRESET.name,
        slug: PLATFORM_DEFAULT_PRESET.slug,
        description: PLATFORM_DEFAULT_PRESET.description,
        isPlatformDefault: true,
      },
    ]);
    expect(
      rulesetPort.insert.mock.calls.some(
        ([model]) => model.isPlatformDefault === true,
      ),
    ).toBe(false);
    expect(
      rulesetPort.insert.mock.calls.map(([model]) => model.slug).sort(),
    ).toEqual(['bpce-main', 'bpce-universal']);
  });

  it('does not restore preset default flags after an administrative promotion', async () => {
    rulesetPort.findBySlug.mockImplementation((slug) => {
      const preset = PLATFORM_RULESET_PRESETS.find(
        (preset) => preset.slug === slug,
      );
      return Promise.resolve(
        preset
          ? {
              ...legacy,
              name: preset.name,
              description: preset.description,
              slug: preset.slug,
              isPlatformDefault: preset.slug === 'bpce-universal',
            }
          : null,
      );
    });
    await service.onModuleInit();
    expect(
      rulesetPort.update.mock.calls.every(
        ([, patch]) => patch.isPlatformDefault === undefined,
      ),
    ).toBe(true);
    expect(rulesetPort.insert.mock.calls).toHaveLength(0);
  });

  it('does not touch files or initialize versions that are already active', async () => {
    rulesetPort.findBySlug.mockResolvedValue(legacy);
    versions.activeForRuleset.mockResolvedValue({ id: 'active' } as never);
    await service.onModuleInit();
    expect(catalogue.initializeFromStorage.mock.calls).toHaveLength(0);
    expect(rulesetCache.ensureReady.mock.calls).toHaveLength(0);
    expect(rulesetPort.insert.mock.calls).toHaveLength(0);
  });

  it('fails startup explicitly when immutable initialization fails', async () => {
    rulesetPort.findBySlug.mockResolvedValue(legacy);
    catalogue.initializeFromStorage.mockRejectedValueOnce(
      new Error('S3 unavailable'),
    );
    await expect(service.onModuleInit()).rejects.toThrow('S3 unavailable');
  });
});
