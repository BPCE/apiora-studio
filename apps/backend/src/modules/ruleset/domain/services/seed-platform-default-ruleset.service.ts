import { randomUUID } from 'node:crypto';
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import {
  PLATFORM_DEFAULT_PRESET,
  PLATFORM_RULESET_PRESETS,
} from '@apiora/contracts';
import { APIORA_NEEDS_RULESET_PATH } from '@apiora/oas-spectral';
import {
  Inject,
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_CACHE_PORT,
  RULESET_PORT,
  STORAGE_INITIALIZATION_LOCK_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';
import { isScalar, isSeq, parseDocument } from 'yaml';

import type { PlatformRulesetPreset } from '@apiora/contracts';
import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { RulesetCachePort } from '@shared/ports/ruleset-cache.port';
import type { StoragePort } from '@shared/ports/storage.port';
import type { StorageInitializationLockPort } from '@shared/ports/storage-initialization-lock.port';

import { buildRulesetCatalogPrefix } from '@common/utils/ruleset-storage-key.util';

import { rulesetSourceLocation } from '../helpers/ruleset-source-location';
import { RulesetCatalogueService } from './ruleset-catalogue.service';

import type { RulesetPort } from '@modules/ruleset/domain/ports/ruleset.port';
import type { PersistRulesetModel } from '../models/persist-ruleset.model';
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
    private readonly catalogue: RulesetCatalogueService,
    @Optional()
    @Inject(STORAGE_INITIALIZATION_LOCK_PORT)
    private readonly initializationLock?: StorageInitializationLockPort,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      if (this.appConfig.storageBackend === 's3') {
        if (!this.initializationLock)
          throw new Error('Source initialization lock is unavailable');
        await this.initializationLock.withLock('platform-catalogue', () =>
          this.ensurePlatformPresets(),
        );
      } else {
        await this.ensurePlatformPresets();
      }
    } catch (error) {
      this.logger.error(
        `Failed to seed platform rulesets: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw error;
    } finally {
      if (this.appConfig.storageBackend === 's3')
        await this.rulesetCache.release?.();
    }
  }

  private async ensurePlatformPresets(): Promise<void> {
    const overridePath = this.appConfig.rulesetPath?.trim();

    if (overridePath) {
      await this.seedSingleFileOverride(overridePath);
      return;
    }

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
      if (await this.catalogue.versions.activeForRuleset(existing.id)) return;

      const storageKey = await this.refreshPresetBundle(existing, preset);
      await this.catalogue.initializeLocal({ ...existing, storageKey });
      return;
    }

    await this.rulesetCache.ensureReady();

    const id = randomUUID();
    const storageKey = await this.writePresetBundle(id, preset.entryFile);
    const created = await this.insertBuiltin({
      id,
      name: preset.name,
      slug: preset.slug,
      description: preset.description,
      source: 'builtin',
      isPlatformDefault:
        preset.isPlatformDefault &&
        !(await this.rulesetPort.findPlatformDefault()),
      storageKey,
    });

    if (created.id !== id) await this.refreshPresetBundle(created, preset);

    await this.catalogue.initializeLocal(created);
    this.logger.log(`Seeded platform preset ${preset.slug} (${id})`);
  }

  private async insertBuiltin(
    model: PersistRulesetModel,
  ): Promise<RulesetModel> {
    try {
      return await this.rulesetPort.insert(model);
    } catch (error) {
      const existing = await this.rulesetPort.findBySlug(model.slug);
      if (existing?.source === 'builtin') return existing;
      throw error;
    }
  }

  /** Reuse pre-presets `apiora-platform-default` so `rulesets_one_platform_default` is not violated. */
  private async adoptLegacyPlatformDefault(
    preset: PlatformRulesetPreset,
  ): Promise<RulesetModel | null> {
    const legacy = await this.rulesetPort.findBySlug(
      LEGACY_PLATFORM_DEFAULT_SLUG,
    );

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
  ): Promise<string> {
    const catalogPrefix = buildRulesetCatalogPrefix(existing.id);
    const catalogAbs = resolve(this.appConfig.storageRoot, catalogPrefix);
    let storageKey =
      this.appConfig.storageBackend === 's3'
        ? existing.storageKey
        : `${catalogPrefix}/${OVERLAY_FILE}`;

    if (
      this.appConfig.storageBackend === 's3' ||
      (await this.bundleIsMissing(catalogAbs, preset.entryFile))
    ) {
      await this.rulesetCache.ensureReady();
      storageKey = await this.writePresetBundle(existing.id, preset.entryFile);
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
    // Default selection is administrative state; restart must not undo a promotion.

    if (Object.keys(updates).length > 0) {
      await this.rulesetPort.update(existing.id, updates);
    }
    return storageKey;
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
    const current = existing ?? (await this.rulesetPort.findPlatformDefault());

    if (current) {
      if (!(await this.catalogue.versions.activeForRuleset(current.id)))
        await this.writeOverrideBundle(overridePath, current.storageKey);

      await this.catalogue.initializeLocal(current);
      return;
    }

    const id = randomUUID();
    const storageKey = `${buildRulesetCatalogPrefix(id)}/ruleset.yaml`;
    await this.writeOverrideBundle(overridePath, storageKey);
    const created = await this.insertBuiltin({
      id,
      name: PLATFORM_DEFAULT_PRESET.name,
      slug: PLATFORM_DEFAULT_PRESET.slug,
      description:
        'Spectral ruleset from APIORA_RULESET_PATH. Used when a project has no activeRulesetId.',
      source: 'builtin',
      isPlatformDefault: true,
      storageKey,
    });

    if (created.id !== id)
      await this.writeOverrideBundle(overridePath, created.storageKey);

    await this.catalogue.initializeLocal(created);
    this.logger.log(`Seeded platform default from APIORA_RULESET_PATH (${id})`);
  }

  /** Keep the existing offline override's Needs import local after moving the entry. */
  private async writeOverrideBundle(
    path: string,
    storageKey: string,
  ): Promise<void> {
    if (this.appConfig.storageBackend === 's3') {
      const { prefix, entry } = rulesetSourceLocation(storageKey);
      const root = await mkdtemp(join(tmpdir(), 'apiora-override-source-'));
      try {
        const content = await readFile(path, 'utf8');
        const document = parseDocument(content);
        const extension = document.get('extends', true);
        const imports = isSeq(extension) ? extension.items : [extension];
        let relocated = false;
        for (const item of imports) {
          if (
            isScalar(item) &&
            typeof item.value === 'string' &&
            resolve(dirname(path), item.value) ===
              resolve(APIORA_NEEDS_RULESET_PATH)
          ) {
            item.value = './apiora-needs-ruleset.yaml';
            await writeFile(
              join(root, 'apiora-needs-ruleset.yaml'),
              await readFile(APIORA_NEEDS_RULESET_PATH),
            );
            relocated = true;
          }
        }
        await writeFile(
          join(root, entry),
          relocated ? document.toString() : content,
        );
        await this.storagePort.writeDirectory(prefix, root);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
      return;
    }
    const content = await readFile(path, 'utf8');
    const document = parseDocument(content);
    const extension = document.get('extends', true);
    const imports = isSeq(extension) ? extension.items : [extension];
    let relocated = false;

    for (const item of imports) {
      if (
        isScalar(item) &&
        typeof item.value === 'string' &&
        resolve(dirname(path), item.value) ===
          resolve(APIORA_NEEDS_RULESET_PATH)
      ) {
        item.value = './apiora-needs-ruleset.yaml';
        await this.storagePort.writeText(
          `${dirname(storageKey)}/apiora-needs-ruleset.yaml`,
          await readFile(APIORA_NEEDS_RULESET_PATH, 'utf8'),
        );
        relocated = true;
      }
    }

    await this.storagePort.writeText(
      storageKey,
      relocated ? document.toString() : content,
    );
  }

  private async writePresetBundle(
    rulesetId: string,
    entryFile: string,
  ): Promise<string> {
    const s3 = this.appConfig.storageBackend === 's3';
    const overlayPath = this.rulesetCache.getOverlayPath();
    if (s3 && !overlayPath)
      throw new Error('Default source directory is unavailable');
    const cacheDir =
      s3 && overlayPath ? dirname(overlayPath) : this.appConfig.rulesetCacheDir;
    const prefix = `${buildRulesetCatalogPrefix(rulesetId)}${s3 ? `/sources/${randomUUID()}` : ''}`;
    const catalogAbs = s3
      ? await mkdtemp(join(tmpdir(), 'apiora-preset-source-'))
      : resolve(this.appConfig.storageRoot, prefix);
    try {
      if (!s3) await rm(catalogAbs, { recursive: true, force: true });
      if (s3) await cp(cacheDir, catalogAbs, { recursive: true });
      else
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
      if (s3) await this.storagePort.writeDirectory(prefix, catalogAbs);
      return `${prefix}/${OVERLAY_FILE}`;
    } finally {
      if (s3) await rm(catalogAbs, { recursive: true, force: true });
    }
  }
}
