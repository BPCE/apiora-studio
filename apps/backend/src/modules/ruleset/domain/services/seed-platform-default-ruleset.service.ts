import { randomUUID } from 'node:crypto';
import { access, cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_PRESETS,
} from '@apiora/contracts';
import { resetSpectralRunnerForTests } from '@apiora/oas-spectral';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_CACHE_PORT,
  RULESET_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { PlatformRulesetPreset } from '@apiora/contracts';
import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { RulesetCachePort } from '@shared/ports/ruleset-cache.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { buildRulesetCatalogPrefix } from '@common/utils/ruleset-storage-key.util';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { RulesetModel } from '../models/ruleset.model';

const OVERLAY_FILE = 'apiora-default-ruleset.yaml';

/** Pre-presets catalogue row from older Apiora releases. */
const LEGACY_PLATFORM_DEFAULT_SLUG = 'apiora-platform-default';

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
      await this.ensurePlatformPresets();
    } catch (error) {
      this.logger.error(
        `Failed to seed platform rulesets: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async ensurePlatformPresets(): Promise<void> {
    const overridePath = this.appConfig.rulesetPath?.trim();
    if (overridePath) {
      await this.seedSingleFileOverride(overridePath);
      return;
    }

    await this.rulesetCache.ensureReady();

    for (const preset of PLATFORM_RULESET_PRESETS) {
      await this.ensurePreset(preset);
    }
  }

  private async ensurePreset(preset: PlatformRulesetPreset): Promise<void> {
    let existing = await this.rulesetPort.findBySlug(preset.slug);
    if (!existing && preset.isPlatformDefault) {
      existing = await this.adoptLegacyPlatformDefault(preset);
    }

    if (existing) {
      await this.refreshPresetBundle(existing, preset);
      return;
    }

    const id = randomUUID();
    await this.writePresetBundle(id, preset.entryFile);
    await this.rulesetPort.insert({
      id,
      name: preset.name,
      slug: preset.slug,
      description: preset.description,
      source: 'builtin',
      isPlatformDefault: preset.isPlatformDefault,
      storageKey: `${buildRulesetCatalogPrefix(id)}/${OVERLAY_FILE}`,
    });
    this.logger.log(`Seeded platform preset ${preset.slug} (${id})`);
  }

  /** Reuse pre-presets `apiora-platform-default` so `rulesets_one_platform_default` is not violated. */
  private async adoptLegacyPlatformDefault(
    preset: PlatformRulesetPreset,
  ): Promise<RulesetModel | null> {
    const legacy =
      (await this.rulesetPort.findBySlug(LEGACY_PLATFORM_DEFAULT_SLUG)) ??
      (await this.rulesetPort.findPlatformDefault());

    if (!legacy || legacy.slug === preset.slug) {
      return legacy;
    }

    const updated = await this.rulesetPort.update(legacy.id, {
      name: preset.name,
      slug: preset.slug,
      description: preset.description,
      isPlatformDefault: true,
    });

    this.logger.log(
      `Migrated legacy platform default “${legacy.slug}” -> ${preset.slug} (${legacy.id})`,
    );
    return updated;
  }

  private async refreshPresetBundle(
    existing: RulesetModel,
    preset: PlatformRulesetPreset,
  ): Promise<void> {
    const catalogPrefix = buildRulesetCatalogPrefix(existing.id);
    const catalogAbs = resolve(this.appConfig.storageRoot, catalogPrefix);
    const storageKey = `${catalogPrefix}/${OVERLAY_FILE}`;

    if (await this.bundleIsMissing(catalogAbs, preset.entryFile)) {
      await this.rulesetCache.ensureReady();
      await this.writePresetBundle(existing.id, preset.entryFile);
      this.logger.log(
        `Refreshed platform preset storage for ${preset.slug} (${existing.id})`,
      );
    }

    const updates: {
      name?: string;
      description?: string;
      storageKey?: string;
      isPlatformDefault?: boolean;
    } = {};

    if (existing.name !== preset.name) {
      updates.name = preset.name;
    }
    if (existing.description !== preset.description) {
      updates.description = preset.description;
    }
    if (existing.storageKey !== storageKey) {
      updates.storageKey = storageKey;
    }
    if (existing.isPlatformDefault !== preset.isPlatformDefault) {
      updates.isPlatformDefault = preset.isPlatformDefault;
    }

    if (Object.keys(updates).length > 0) {
      await this.rulesetPort.update(existing.id, updates);
    }
  }

  private async bundleIsMissing(
    catalogAbs: string,
    entryFile: string,
  ): Promise<boolean> {
    try {
      await access(join(catalogAbs, 'rulesets', entryFile));
      await access(join(catalogAbs, 'apiora-needs-ruleset.yaml'));
      await access(join(catalogAbs, OVERLAY_FILE));
      return false;
    } catch {
      return true;
    }
  }

  /** Tests / offline: seed only Business API from a self-contained YAML file. */
  private async seedSingleFileOverride(overridePath: string): Promise<void> {
    const existing = await this.rulesetPort.findBySlug(
      PLATFORM_DEFAULT_PRESET.slug,
    );
    if (existing || (await this.rulesetPort.findPlatformDefault())) {
      return;
    }

    const id = randomUUID();
    const storageKey = `${buildRulesetCatalogPrefix(id)}/ruleset.yaml`;
    await this.storagePort.writeText(
      storageKey,
      await readFile(overridePath, 'utf8'),
    );
    await this.rulesetPort.insert({
      id,
      name: PLATFORM_DEFAULT_PRESET.name,
      slug: PLATFORM_DEFAULT_PRESET.slug,
      description:
        'Spectral ruleset from APIORA_RULESET_PATH. Used when a project has no activeRulesetId.',
      source: 'builtin',
      isPlatformDefault: true,
      storageKey,
    });
    this.logger.log(`Seeded platform default from APIORA_RULESET_PATH (${id})`);
  }

  private async writePresetBundle(
    rulesetId: string,
    entryFile: string,
  ): Promise<void> {
    const cacheDir = this.appConfig.rulesetCacheDir;
    const catalogAbs = resolve(
      this.appConfig.storageRoot,
      buildRulesetCatalogPrefix(rulesetId),
    );

    await rm(catalogAbs, { recursive: true, force: true });
    await cp(join(cacheDir, 'rulesets'), join(catalogAbs, 'rulesets'), {
      recursive: true,
    });
    await cp(
      join(cacheDir, 'apiora-needs-ruleset.yaml'),
      join(catalogAbs, 'apiora-needs-ruleset.yaml'),
    );
    await writeFile(
      join(catalogAbs, OVERLAY_FILE),
      `# Generated by Apiora. Do not edit.
extends:
  - ./rulesets/${entryFile}
  - ./apiora-needs-ruleset.yaml

rules: {}
`,
      'utf8',
    );
    resetSpectralRunnerForTests();
  }
}
