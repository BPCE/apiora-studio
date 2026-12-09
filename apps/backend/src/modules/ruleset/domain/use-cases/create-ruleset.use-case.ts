import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { RULESET_PORT, STORAGE_PORT } from '@shared/tokens/port.tokens';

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
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async execute(model: CreateRulesetModel): Promise<RulesetDetailModel> {
    const id = randomUUID();
    const gitSource = resolveRulesetGitSource(model);

    const imported = await importRulesetFromGit({
      rulesetId: id,
      storage: this.storage,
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
