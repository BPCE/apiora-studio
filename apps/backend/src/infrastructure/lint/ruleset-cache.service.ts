import { access } from 'node:fs/promises';

import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_ENTRY_FILES,
} from '@apiora/contracts';
import {
  APIORA_NEEDS_RULESET_PATH,
  ensureDefaultRulesetCache,
  getDefaultRulesetOverlayPath,
} from '@apiora/oas-spectral';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';

import type { DefaultRulesetCacheResult } from '@apiora/oas-spectral';
import type { RulesetCachePort } from '@shared/ports/ruleset-cache.port';

import { ConfigurationService } from '@infrastructure/config/configuration.service';

@Injectable()
export class RulesetCacheService implements OnModuleInit, RulesetCachePort {
  private readonly logger = new Logger(RulesetCacheService.name);
  private cacheResult: DefaultRulesetCacheResult | null = null;

  constructor(private readonly configurationService: ConfigurationService) {}

  async onModuleInit(): Promise<void> {
    await this.ensureReady();
  }

  /** Re-sync when the cache directory was removed (e.g. manual delete while the app is running). */
  async ensureReady(): Promise<void> {
    if (this.configurationService.rulesetPath) {
      this.logger.log(
        'Skipping default ruleset cache sync (APIORA_RULESET_PATH override is set)',
      );
      return;
    }

    const cacheDir = this.configurationService.rulesetCacheDir;
    const repoUrl = this.configurationService.defaultRulesetRepoUrl?.trim();
    if (!repoUrl) {
      throw new Error(
        'DEFAULT_RULESET_REPO_URL is required unless APIORA_RULESET_PATH is set',
      );
    }

    const syncOptions = {
      cacheDir,
      apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
      repoUrl,
      ref: this.configurationService.defaultRulesetRef,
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

    try {
      getDefaultRulesetOverlayPath();
      return;
    } catch {
      // overlay path not registered yet, continue with sync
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
