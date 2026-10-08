import { Inject, Injectable } from '@nestjs/common';
import {
  ACTIVE_RULESET_USAGE_PORT,
  RULESET_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { ActiveRulesetUsagePort } from '@shared/ports/active-ruleset-usage.port';
import type { StoragePort } from '@shared/ports/storage.port';

import { buildRulesetCatalogPrefix } from '@common/utils/ruleset-storage-key.util';
import {
  RulesetConflictError,
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { formatRulesetInUseMessage } from '@modules/ruleset/domain/helpers/format-ruleset-in-use-message';
import { withRulesetOperationLock } from '@modules/ruleset/domain/helpers/ruleset-operation-lock';

import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class DeleteRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(ACTIVE_RULESET_USAGE_PORT)
    private readonly activeRulesetUsagePort: ActiveRulesetUsagePort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(id: string): Promise<void> {
    return withRulesetOperationLock(id, () => this.executeLocked(id));
  }

  private async executeLocked(id: string): Promise<void> {
    const existing = await this.rulesetPort.findById(id);
    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    if (existing.source === 'builtin' || existing.isPlatformDefault) {
      throw new RulesetValidationError(
        'Built-in platform rulesets cannot be deleted',
      );
    }

    const projectsUsing =
      await this.activeRulesetUsagePort.listProjectsUsing(id);
    if (projectsUsing.length > 0) {
      throw new RulesetConflictError(formatRulesetInUseMessage(projectsUsing));
    }

    const deleted = await this.rulesetPort.deleteById(id);
    if (!deleted) {
      throw new RulesetNotFoundError(id);
    }

    await this.storagePort
      .deletePrefix(buildRulesetCatalogPrefix(id))
      .catch(() => undefined);
  }
}
