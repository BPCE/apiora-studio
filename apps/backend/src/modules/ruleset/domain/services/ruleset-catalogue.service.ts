import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';

import { PLATFORM_RULESET_PRESETS } from '@apiora/contracts';
import {
  APIORA_NEEDS_RULESET_PATH,
  gitCloneShallow,
  prepareRulesetBundle,
  resolveGitCloneUrl,
} from '@apiora/oas-spectral';
import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_BUNDLE_PORT,
  RULESET_PORT,
  RULESET_VERSION_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';

import {
  RulesetNotFoundError,
  RulesetValidationError,
} from '../errors/ruleset.error';
import { resolveRulesetEntryPathInClone } from '../helpers/import-ruleset-from-source';
import { rulesetSourceLocation } from '../helpers/ruleset-source-location';

import type { RulesetModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';
import type {
  RulesetBundlePort,
  RulesetVersionPort,
} from '../ports/ruleset-version.port';

@Injectable()
export class RulesetCatalogueService {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesets: RulesetPort,
    @Inject(RULESET_VERSION_PORT) readonly versions: RulesetVersionPort,
    @Inject(RULESET_BUNDLE_PORT) private readonly bundles: RulesetBundlePort,
    @Inject(APP_CONFIG_PORT) private readonly config: AppConfigPort,
    @Optional() @Inject(STORAGE_PORT) private readonly storage?: StoragePort,
  ) {}

  /** First activation only, from files already provisioned locally; never fetches Git. */
  async initializeLocal(ruleset: RulesetModel) {
    if (await this.versions.activeForRuleset(ruleset.id)) return;

    if (this.config.storageBackend === 's3') {
      if (!this.storage) throw new Error('S3 source storage is unavailable');
      const { prefix, entry } = rulesetSourceLocation(ruleset.storageKey);
      const version = await this.storage.withDirectory(prefix, (root) =>
        this.synchronizeDirectory(ruleset.id, root, entry),
      );
      await this.bundles.read(version);
      await this.versions.activateInitial(ruleset.id, version.id);
      return;
    }
    const root = resolve(
      this.config.storageRoot,
      `catalog/rulesets-global/${ruleset.id}`,
    );
    const entry = relative(
      root,
      resolve(this.config.storageRoot, ruleset.storageKey),
    )
      .split('\\')
      .join('/');
    const version = await this.synchronizeDirectory(ruleset.id, root, entry);
    await this.bundles.read(version);
    await this.versions.activateInitial(ruleset.id, version.id);
  }

  async sync(id: string, gitToken?: string) {
    const ruleset = await this.rulesets.findById(id);

    if (!ruleset) throw new RulesetNotFoundError(id);

    // Candidate imports never rewrite the local legacy catalogue or the active pointer.
    const preset = PLATFORM_RULESET_PRESETS.find(
      (preset) => preset.slug === ruleset.slug,
    );
    const git =
      ruleset.git ??
      (preset && this.config.rulesetGitSource
        ? {
            ...this.config.rulesetGitSource,
            entryPath: `rulesets/${preset.entryFile}`,
          }
        : null);

    if (git) {
      const root = await mkdtemp(join(tmpdir(), 'apiora-ruleset-candidate-'));

      try {
        const commit = await gitCloneShallow(
          resolveGitCloneUrl(git.repoUrl, gitToken),
          git.ref,
          root,
        );
        const entry = await resolveRulesetEntryPathInClone(root, git.entryPath);
        let bundleEntry = entry;

        if (preset) {
          await mkdir(join(root, '.apiora'));
          await writeFile(
            join(root, '.apiora/needs.yaml'),
            await readFile(APIORA_NEEDS_RULESET_PATH),
          );
          await writeFile(
            join(root, '.apiora/entry.yaml'),
            `extends:\n  - ${JSON.stringify(`../${entry}`)}\n  - ./needs.yaml\nrules: {}\n`,
          );
          bundleEntry = '.apiora/entry.yaml';
        }

        return await this.synchronizeDirectory(id, root, bundleEntry, commit);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }

    if (this.config.storageBackend === 's3') {
      if (!this.storage) throw new Error('S3 source storage is unavailable');
      const { prefix, entry } = rulesetSourceLocation(ruleset.storageKey);
      return this.storage.withDirectory(prefix, (root) =>
        this.synchronizeDirectory(id, root, entry),
      );
    }
    const root = resolve(
      this.config.storageRoot,
      `catalog/rulesets-global/${id}`,
    );
    const entry = relative(
      root,
      resolve(this.config.storageRoot, ruleset.storageKey),
    )
      .split('\\')
      .join('/');
    return this.synchronizeDirectory(id, root, entry);
  }

  async synchronizeDirectory(
    rulesetId: string,
    root: string,
    entry: string,
    commitSha: string | null = null,
  ) {
    const bundle = await prepareRulesetBundle(root, entry).catch(
      (error: unknown) => {
        throw new RulesetValidationError(
          `Invalid ruleset bundle: ${error instanceof Error ? error.message : String(error)}`,
        );
      },
    );
    // PUT + verified GET before INSERT. On SQL failure the content-addressed orphan is safe to reuse.
    const reference = await this.bundles.put(bundle.bytes, bundle.hash);
    return this.versions.register({
      rulesetId,
      bundleHash: bundle.hash,
      reference,
      commitSha,
    });
  }

  async promote(rulesetId: string, versionId: string, makeDefault = false) {
    const version = await this.versions.find(versionId);

    if (!version || version.rulesetId !== rulesetId)
      throw new RulesetValidationError(
        'Unknown stored version for this ruleset',
      );

    await this.bundles.read(version); // No S3 operation within the promotion transaction.
    return {
      promotionId: await this.versions.promote(
        rulesetId,
        versionId,
        makeDefault,
      ),
    };
  }
}
