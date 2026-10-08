import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG_PORT, RULESET_PORT } from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';

import {
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { assertRulesetMutable } from '@modules/ruleset/domain/helpers/assert-ruleset-mutable';
import { importRulesetFromGit } from '@modules/ruleset/domain/helpers/import-ruleset-from-source';
import { withRulesetOperationLock } from '@modules/ruleset/domain/helpers/ruleset-operation-lock';

import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class SyncRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
  ) {}

  async execute(
    id: string,
    options: { gitToken?: string } = {},
  ): Promise<RulesetDetailModel> {
    return withRulesetOperationLock(id, () => this.executeLocked(id, options));
  }

  private async executeLocked(
    id: string,
    options: { gitToken?: string },
  ): Promise<RulesetDetailModel> {
    const existing = await this.rulesetPort.findById(id);
    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    assertRulesetMutable(existing, 'synced');

    if (!existing.git?.repoUrl || !existing.git.ref) {
      throw new RulesetValidationError(
        'This ruleset has no Git repository to sync. Set a repository URL first.',
      );
    }

    const imported = await importRulesetFromGit({
      rulesetId: id,
      storageRoot: this.appConfig.storageRoot,
      git: {
        repoUrl: existing.git.repoUrl,
        ref: existing.git.ref,
        ...(existing.git.entryPath
          ? { entryPath: existing.git.entryPath }
          : {}),
      },
      gitToken: options.gitToken,
    });

    try {
      const updated = await this.rulesetPort.update(id, {
        storageKey: imported.storageKey,
        git: {
          repoUrl: imported.git.repoUrl,
          ref: imported.git.ref,
          entryPath: imported.git.entryPath,
          commitSha: imported.git.commitSha,
          syncedAt: imported.git.syncedAt,
        },
      });

      if (!updated) {
        throw new RulesetNotFoundError(id);
      }

      await imported.finalizeStorage().catch(() => undefined);
      return { ...updated, content: imported.content };
    } catch (error) {
      await imported.rollbackStorage();
      throw error;
    }
  }
}
