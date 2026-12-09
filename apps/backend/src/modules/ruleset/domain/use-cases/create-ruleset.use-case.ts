import { randomUUID } from 'node:crypto';

import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  RULESET_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { slugify } from '@common/utils/slugify.util';
import { RulesetConflictError } from '@modules/ruleset/domain/errors/ruleset.error';
import { importRulesetFromGit } from '@modules/ruleset/domain/helpers/import-ruleset-from-source';
import { resolveRulesetGitSource } from '@modules/ruleset/domain/helpers/resolve-ruleset-git-source';

import type { CreateRulesetModel } from '../models/create-ruleset.model';
import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class CreateRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
    @Optional() @Inject(STORAGE_PORT) private readonly storage?: StoragePort,
  ) {}

  async execute(model: CreateRulesetModel): Promise<RulesetDetailModel> {
    if (this.appConfig.storageBackend === 's3' && !this.storage)
      throw new Error('S3 source storage is unavailable');
    const id = randomUUID();
    const storageRoot = this.appConfig.storageRoot;
    const gitSource = resolveRulesetGitSource(model);

    const imported = await importRulesetFromGit({
      rulesetId: id,
      storageRoot,
      storage:
        this.appConfig.storageBackend === 's3' ? this.storage : undefined,
      git: gitSource,
      gitToken: model.gitToken,
    });

    try {
      const slug = await this.resolveUniqueSlug(
        slugify(model.name) || 'ruleset',
      );
      const created = await this.rulesetPort.insert({
        id,
        name: model.name,
        slug,
        description: model.description,
        source: 'uploaded',
        isPlatformDefault: false,
        storageKey: imported.storageKey,
        git: {
          repoUrl: imported.git.repoUrl,
          ref: imported.git.ref,
          entryPath: imported.git.entryPath,
          commitSha: imported.git.commitSha,
          syncedAt: imported.git.syncedAt,
        },
      });

      await imported.finalizeStorage().catch(() => undefined);
      return { ...created, content: imported.content };
    } catch (error) {
      await imported.rollbackStorage();
      throw error;
    }
  }

  private async resolveUniqueSlug(base: string): Promise<string> {
    let candidate = base;
    let suffix = 2;

    while (await this.rulesetPort.findBySlug(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
      if (suffix > 1000) {
        throw new RulesetConflictError(
          `Unable to allocate a unique slug for "${base}"`,
        );
      }
    }

    return candidate;
  }
}
