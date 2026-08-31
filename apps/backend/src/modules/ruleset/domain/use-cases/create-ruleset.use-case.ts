import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { slugify } from '@common/utils/slugify.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import { RulesetConflictError } from '@modules/ruleset/domain/errors/ruleset.error';
import {
  importRulesetFromFileUrl,
  importRulesetFromGit,
} from '@modules/ruleset/domain/services/import-ruleset-from-source';
import { resolveRulesetGitSource } from '@modules/ruleset/domain/services/resolve-ruleset-git-source';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { CreateRulesetModel } from '../models/create-ruleset.model';
import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class CreateRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    private readonly configurationService: ConfigurationService,
  ) {}

  async execute(model: CreateRulesetModel): Promise<RulesetDetailModel> {
    const id = randomUUID();
    const storageRoot = this.configurationService.storageRoot;
    const gitSource = resolveRulesetGitSource(model);

    const imported = gitSource
      ? await importRulesetFromGit({
          rulesetId: id,
          storageRoot,
          git: gitSource,
        })
      : await importRulesetFromFileUrl({
          rulesetId: id,
          storageRoot,
          sourceUrl: model.sourceUrl!,
        });

    const slug = await this.resolveUniqueSlug(slugify(model.name) || 'ruleset');

    try {
      const created = await this.rulesetPort.insert({
        id,
        name: model.name,
        slug,
        description: model.description,
        source: 'uploaded',
        isPlatformDefault: false,
        storageKey: imported.storageKey,
        git: imported.git
          ? {
              repoUrl: imported.git.repoUrl,
              ref: imported.git.ref,
              entryPath: imported.git.entryPath,
              commitSha: imported.git.commitSha,
              syncedAt: imported.git.syncedAt,
            }
          : null,
      });

      return { ...created, content: imported.content };
    } catch (error) {
      await this.storagePort
        .deletePrefix(imported.catalogPrefix)
        .catch(() => undefined);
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
