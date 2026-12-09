import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_ENTRY_FILES,
} from '@apiora/contracts';
import {
  APIORA_NEEDS_RULESET_PATH,
  ensureDefaultRulesetCache,
} from '@apiora/oas-spectral';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  STORAGE_INITIALIZATION_LOCK_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { DefaultRulesetCacheResult } from '@apiora/oas-spectral';
import type { RulesetCachePort } from '@shared/ports/ruleset-cache.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { StorageInitializationLockPort } from '@shared/ports/storage-initialization-lock.port';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { initializeDefaultSources } from '@infrastructure/storage/default-ruleset-sources';
import { objectHash } from '@infrastructure/storage/s3-immutable-object';

@Injectable()
export class RulesetCacheService implements RulesetCachePort {
  private readonly logger = new Logger(RulesetCacheService.name);
  private cacheResult: DefaultRulesetCacheResult | null = null;

  private ephemeralRoot: string | null = null;
  private initialization: Promise<void> | null = null;

  constructor(
    private readonly configurationService: ConfigurationService,
    @Optional() @Inject(STORAGE_PORT) private readonly storage?: StoragePort,
    @Optional()
    @Inject(STORAGE_INITIALIZATION_LOCK_PORT)
    private readonly initializationLock?: StorageInitializationLockPort,
  ) {}

  async release(): Promise<void> {
    if (!this.ephemeralRoot) return;
    await rm(this.ephemeralRoot, { recursive: true, force: true });
    this.ephemeralRoot = null;
    this.cacheResult = null;
  }

  onModuleDestroy(): Promise<void> {
    return this.release();
  }

  /** Re-sync when the cache directory was removed (e.g. manual delete while the app is running). */
  ensureReady(): Promise<void> {
    this.initialization ??= this.initialize().finally(() => {
      this.initialization = null;
    });
    return this.initialization;
  }

  private async initialize(): Promise<void> {
    const source = this.configurationService.rulesetSource;

    if (source.kind === 'path') {
      this.logger.log(
        'Skipping default ruleset cache sync (APIORA_RULESET_PATH override is set)',
      );
      return;
    }

    if (this.configurationService.storageBackend === 's3') {
      if (this.cacheResult) return;
      if (!this.storage || !this.initializationLock)
        throw new Error('S3 source bootstrap dependencies are unavailable');
      const identity = objectHash(
        Buffer.from(
          JSON.stringify({ ...source, entries: PLATFORM_RULESET_ENTRY_FILES }),
        ),
      );
      this.ephemeralRoot = await mkdtemp(
        join(tmpdir(), 'apiora-default-sources-'),
      );
      try {
        this.cacheResult = await initializeDefaultSources(
          this.storage,
          this.initializationLock,
          source,
          identity,
          this.ephemeralRoot,
        );
      } catch (error) {
        await this.release();
        throw error;
      }
      return;
    }

    const cacheDir = this.configurationService.rulesetCacheDir;
    const syncOptions = {
      cacheDir,
      // Validate provisioned files through the existing cache checks, without Git.
      offline:
        process.env.NODE_ENV === 'production' &&
        !/^[a-f0-9]{40}$/i.test(source.ref),
      apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
      repoUrl: source.repoUrl,
      ref: source.ref,
      defaultEntryFile: PLATFORM_DEFAULT_PRESET.entryFile,
      requiredEntryFiles: PLATFORM_RULESET_ENTRY_FILES,
    };

    if (this.cacheResult) {
      try {
        await access(this.cacheResult.overlayPath);
        this.cacheResult = await ensureDefaultRulesetCache(syncOptions);
        return;
      } catch {
        this.logger.warn(
          `Ruleset cache missing at ${this.cacheResult.overlayPath}, re-syncing...`,
        );
        this.cacheResult = null;
      }
    }

    this.logger.log(`Syncing default ruleset cache to ${cacheDir}...`);
    this.cacheResult = await ensureDefaultRulesetCache(syncOptions);

    this.logger.log(
      `Default ruleset cache ready at ${this.cacheResult.overlayPath} (commit ${this.cacheResult.commitSha})`,
    );
  }

  getCacheResult(): DefaultRulesetCacheResult | null {
    return this.cacheResult;
  }

  getOverlayPath(): string | undefined {
    return this.cacheResult?.overlayPath;
  }
}
