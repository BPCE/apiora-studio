import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import {
  getDefaultRulesetOverlayPath,
  RulesetCacheNotReadyError,
} from '@apiora/oas-spectral';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';

import { buildRulesetStorageKey } from '@common/utils/ruleset-storage-key.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RulesetCacheService } from '@infrastructure/lint/ruleset-cache.service';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';

const PLATFORM_DEFAULT_NAME = 'Apiora platform default';
const PLATFORM_DEFAULT_SLUG = 'apiora-platform-default';
const PLATFORM_DEFAULT_DESCRIPTION =
  'Spectral ruleset synced from the platform default cache (or APIORA_RULESET_PATH). Lint still uses the env-driven runner until project activeRulesetId is wired.';

@Injectable()
export class SeedPlatformDefaultRulesetService implements OnModuleInit {
  private readonly logger = new Logger(SeedPlatformDefaultRulesetService.name);

  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    private readonly configurationService: ConfigurationService,
    private readonly rulesetCacheService: RulesetCacheService,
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
      return;
    }

    await this.rulesetCacheService.ensureReady();
    const content = await this.readDefaultRulesetContent();
    const id = randomUUID();
    const storageKey = buildRulesetStorageKey(id);

    await this.storagePort.writeText(storageKey, content);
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

  private async readDefaultRulesetContent(): Promise<string> {
    const overridePath = this.configurationService.rulesetPath?.trim();
    if (overridePath) {
      return readFile(overridePath, 'utf8');
    }

    try {
      return await readFile(getDefaultRulesetOverlayPath(), 'utf8');
    } catch (error) {
      if (error instanceof RulesetCacheNotReadyError) {
        const cache = this.rulesetCacheService.getCacheResult();
        if (cache?.overlayPath) {
          return readFile(cache.overlayPath, 'utf8');
        }
      }
      throw error;
    }
  }
}
