import { Inject, Injectable } from '@nestjs/common';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RULESET_PORT } from '@infrastructure/tokens/port.tokens';
import {
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { importRulesetFromGit } from '@modules/ruleset/domain/services/import-ruleset-from-source';
import { withRulesetOperationLock } from '@modules/ruleset/domain/services/ruleset-operation-lock';

import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class SyncRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    private readonly configurationService: ConfigurationService,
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

    if (!existing.git?.repoUrl || !existing.git.ref) {
      throw new RulesetValidationError(
        'This ruleset has no Git repository to sync. Set a repository URL first.',
      );
    }

    const imported = await importRulesetFromGit({
      rulesetId: id,
      storageRoot: this.configurationService.storageRoot,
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
