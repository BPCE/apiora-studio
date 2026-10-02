import { randomUUID } from 'node:crypto';
import { access } from 'node:fs/promises';
import { cp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  getDefaultRulesetOverlayPath,
  resetSpectralRunnerForTests,
  RulesetCacheNotReadyError,
} from '@apiora/oas-spectral';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_CACHE_PORT,
  RULESET_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { RulesetCachePort } from '@shared/ports/ruleset-cache.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { buildRulesetCatalogPrefix } from '@common/utils/ruleset-storage-key.util';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { RulesetModel } from '../models/ruleset.model';

const PLATFORM_DEFAULT_NAME = 'Apiora platform default';
const PLATFORM_DEFAULT_SLUG = 'apiora-platform-default';
const PLATFORM_DEFAULT_DESCRIPTION =
  'Spectral ruleset synced from the platform default cache (or APIORA_RULESET_PATH). Used when a project has no activeRulesetId.';
const PLATFORM_DEFAULT_OVERLAY_FILE = 'apiora-default-ruleset.yaml';

@Injectable()
export class SeedPlatformDefaultRulesetService implements OnModuleInit {
  private readonly logger = new Logger(SeedPlatformDefaultRulesetService.name);

  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
    @Inject(RULESET_CACHE_PORT)
    private readonly rulesetCache: RulesetCachePort,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensurePlatformDefault();
    } catch (error) {
      this.logger.error(
        `Failed to seed platform default ruleset: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async ensurePlatformDefault(): Promise<void> {
    const existing = await this.rulesetPort.findPlatformDefault();
    if (existing) {
      await this.repairPlatformDefaultIfNeeded(existing);
      return;
    }

    const overridePath = this.appConfig.rulesetPath?.trim();
    if (overridePath) {
      await this.seedSingleFileOverride(overridePath);
      return;
    }

    await this.rulesetCache.ensureReady();
    await this.seedFromRulesetCache();
  }

  /** Repair missing bundle or refresh shipped Apiora Needs rules when the cache updates. */
  private async repairPlatformDefaultIfNeeded(
    existing: RulesetModel,
  ): Promise<void> {
    const catalogPrefix = buildRulesetCatalogPrefix(existing.id);
    const catalogAbs = resolve(this.appConfig.storageRoot, catalogPrefix);

    if (this.appConfig.rulesetPath?.trim()) {
      const bundledMainRuleset = join(
        catalogAbs,
        'rulesets',
        'main-ruleset.yaml',
      );
      try {
        await access(bundledMainRuleset);
      } catch {
        this.logger.warn(
          `Platform default ruleset ${existing.id} is missing bundled files; set APIORA_RULESET_PATH to a self-contained ruleset or re-seed the database`,
        );
      }
      return;
    }

    const needsRepair =
      await this.platformDefaultCatalogNeedsRepair(catalogAbs);
    if (!needsRepair) {
      return;
    }

    await this.rulesetCache.ensureReady();
    await this.copyRulesetCacheBundle(existing.id);

    const storageKey = `${catalogPrefix}/${PLATFORM_DEFAULT_OVERLAY_FILE}`;
    if (existing.storageKey !== storageKey) {
      await this.rulesetPort.update(existing.id, { storageKey });
    }

    this.logger.log(
      `Repaired platform default ruleset storage for ${existing.id}`,
    );
  }

  private async platformDefaultCatalogNeedsRepair(
    catalogAbs: string,
  ): Promise<boolean> {
    const bundledMainRuleset = join(
      catalogAbs,
      'rulesets',
      'main-ruleset.yaml',
    );

    try {
      await access(bundledMainRuleset);
    } catch {
      return true;
    }

    const cacheDir = this.appConfig.rulesetCacheDir;
    const cacheNeedsPath = join(cacheDir, 'apiora-needs-ruleset.yaml');
    const catalogNeedsPath = join(catalogAbs, 'apiora-needs-ruleset.yaml');

    try {
      const [cacheNeeds, catalogNeeds] = await Promise.all([
        readFile(cacheNeedsPath, 'utf8'),
        readFile(catalogNeedsPath, 'utf8'),
      ]);
      return cacheNeeds !== catalogNeeds;
    } catch {
      return true;
    }
  }

  private async seedSingleFileOverride(overridePath: string): Promise<void> {
    const id = randomUUID();
    const catalogPrefix = buildRulesetCatalogPrefix(id);
    const storageKey = `${catalogPrefix}/ruleset.yaml`;
    const content = await readFile(overridePath, 'utf8');
    await this.storagePort.writeText(storageKey, content);
    await this.insertPlatformDefault(id, storageKey);
  }

  private async seedFromRulesetCache(): Promise<void> {
    const id = randomUUID();
    await this.copyRulesetCacheBundle(id);
    const storageKey = `${buildRulesetCatalogPrefix(id)}/${PLATFORM_DEFAULT_OVERLAY_FILE}`;
    await this.insertPlatformDefault(id, storageKey);
  }

  private async copyRulesetCacheBundle(rulesetId: string): Promise<void> {
    const cacheDir = this.appConfig.rulesetCacheDir;
    const overlayPath = this.resolveOverlayPath(cacheDir);
    const catalogPrefix = buildRulesetCatalogPrefix(rulesetId);
    const catalogAbs = resolve(this.appConfig.storageRoot, catalogPrefix);

    await rm(catalogAbs, { recursive: true, force: true });
    await cp(join(cacheDir, 'rulesets'), join(catalogAbs, 'rulesets'), {
      recursive: true,
    });
    await cp(
      join(cacheDir, 'apiora-needs-ruleset.yaml'),
      join(catalogAbs, 'apiora-needs-ruleset.yaml'),
    );
    await cp(overlayPath, join(catalogAbs, PLATFORM_DEFAULT_OVERLAY_FILE));
    resetSpectralRunnerForTests();
  }

  private resolveOverlayPath(cacheDir: string): string {
    try {
      return getDefaultRulesetOverlayPath();
    } catch (error) {
      if (error instanceof RulesetCacheNotReadyError) {
        const overlayPath = this.rulesetCache.getOverlayPath();
        if (overlayPath) {
          return overlayPath;
        }
      }
      return join(cacheDir, PLATFORM_DEFAULT_OVERLAY_FILE);
    }
  }

  private async insertPlatformDefault(
    id: string,
    storageKey: string,
  ): Promise<void> {
    await this.rulesetPort.insert({
      id,
      name: PLATFORM_DEFAULT_NAME,
      slug: PLATFORM_DEFAULT_SLUG,
      description: PLATFORM_DEFAULT_DESCRIPTION,
      source: 'builtin',
      isPlatformDefault: true,
      storageKey,
    });

    this.logger.log(`Seeded platform default ruleset ${id}`);
  }
}
