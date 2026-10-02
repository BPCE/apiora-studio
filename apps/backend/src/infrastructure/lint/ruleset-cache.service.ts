import { access } from 'node:fs/promises';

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

    if (this.cacheResult) {
      try {
        await access(this.cacheResult.overlayPath);
        this.cacheResult = await ensureDefaultRulesetCache({
          cacheDir,
          apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
          defaultRulesetUrl: this.configurationService.defaultRulesetUrl,
          defaultRulesetRepoUrl:
            this.configurationService.defaultRulesetRepoUrl,
          defaultRulesetRef: this.configurationService.defaultRulesetRef,
        });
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
    this.cacheResult = await ensureDefaultRulesetCache({
      cacheDir,
      apioraNeedsRulesetPath: APIORA_NEEDS_RULESET_PATH,
      defaultRulesetUrl: this.configurationService.defaultRulesetUrl,
      defaultRulesetRepoUrl: this.configurationService.defaultRulesetRepoUrl,
      defaultRulesetRef: this.configurationService.defaultRulesetRef,
    });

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
