import { Inject, Injectable } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { slugify } from '@common/utils/slugify.util';
import {
  RulesetConflictError,
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { assertRulesetMutable } from '@modules/ruleset/domain/helpers/assert-ruleset-mutable';
import { importRulesetFromGit } from '@modules/ruleset/domain/helpers/import-ruleset-from-source';
import { resolveRulesetGitSource } from '@modules/ruleset/domain/helpers/resolve-ruleset-git-source';
import { withRulesetOperationLock } from '@modules/ruleset/domain/helpers/ruleset-operation-lock';
import { readRulesetSource } from '@modules/ruleset/domain/helpers/ruleset-source-location';

import type { RulesetDetailModel, RulesetModel } from '../models/ruleset.model';
import type { UpdateRulesetModel } from '../models/update-ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class UpdateRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
  ) {}

  async execute(
    id: string,
    model: UpdateRulesetModel,
  ): Promise<RulesetDetailModel> {
    return withRulesetOperationLock(id, () => this.executeLocked(id, model));
  }

  private async executeLocked(
    id: string,
    model: UpdateRulesetModel,
  ): Promise<RulesetDetailModel> {
    const existing = await this.rulesetPort.findById(id);
    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    assertRulesetMutable(existing, 'updated');

    let nextSlug: string | undefined;
    if (model.name !== undefined && model.name !== existing.name) {
      nextSlug = await this.resolveUniqueSlug(
        slugify(model.name) || existing.slug,
        id,
      );
    }

    let nextContent: string | undefined;
    let nextStorageKey: string | undefined;
    let finalizeStorage: (() => Promise<void>) | undefined;
    let rollbackStorage: (() => Promise<void>) | undefined;
    let nextGit = undefined as
      | {
          repoUrl: string | null;
          ref: string | null;
          entryPath: string | null;
          commitSha: string | null;
          syncedAt: Date | null;
        }
      | undefined;

    const hasGitInput =
      model.repoUrl !== undefined ||
      model.entryPath !== undefined ||
      model.ref !== undefined ||
      model.gitToken !== undefined;

    if (hasGitInput) {
      const repoUrl = model.repoUrl ?? existing.git?.repoUrl;
      if (!repoUrl) {
        throw new RulesetValidationError(
          'Unable to resolve Git source. Provide a repository URL.',
        );
      }

      const imported = await importRulesetFromGit({
        rulesetId: id,
        storageRoot: this.appConfig.storageRoot,
        storage:
          this.appConfig.storageBackend === 's3' ? this.storagePort : undefined,
        git: resolveRulesetGitSource({
          repoUrl,
          ref: model.ref ?? existing.git?.ref,
          entryPath:
            model.entryPath === null
              ? undefined
              : (model.entryPath ?? existing.git?.entryPath),
        }),
        gitToken: model.gitToken,
      });
      nextContent = imported.content;
      nextStorageKey = imported.storageKey;
      finalizeStorage = imported.finalizeStorage;
      rollbackStorage = imported.rollbackStorage;
      nextGit = {
        repoUrl: imported.git.repoUrl,
        ref: imported.git.ref,
        entryPath: imported.git.entryPath,
        commitSha: imported.git.commitSha,
        syncedAt: imported.git.syncedAt,
      };
    }

    let updated: RulesetModel;
    try {
      const persisted = await this.rulesetPort.update(id, {
        name: model.name,
        slug: nextSlug,
        description: model.description,
        storageKey: nextStorageKey,
        git: nextGit,
      });

      if (!persisted) {
        throw new RulesetNotFoundError(id);
      }
      updated = persisted;
    } catch (error) {
      await rollbackStorage?.();
      throw error;
    }

    await finalizeStorage?.().catch(() => undefined);
    const content =
      nextContent ??
      (await readRulesetSource(this.storagePort, updated.storageKey));

    return { ...updated, content };
  }

  private async resolveUniqueSlug(
    base: string,
    excludeId: string,
  ): Promise<string> {
    let candidate = base;
    let suffix = 2;

    while (true) {
      const clash = await this.rulesetPort.findBySlug(candidate);
      if (!clash || clash.id === excludeId) {
        return candidate;
      }
      candidate = `${base}-${suffix}`;
      suffix += 1;
      if (suffix > 1000) {
        throw new RulesetConflictError(
          `Unable to allocate a unique slug for "${base}"`,
        );
      }
    }
  }
}
