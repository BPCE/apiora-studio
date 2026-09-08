import { Inject, Injectable } from '@nestjs/common';

import { buildRulesetCatalogPrefix } from '@common/utils/ruleset-storage-key.util';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import {
  RulesetConflictError,
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { formatRulesetInUseMessage } from '@modules/ruleset/domain/services/format-ruleset-in-use-message';
import { withRulesetOperationLock } from '@modules/ruleset/domain/services/ruleset-operation-lock';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class DeleteRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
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

    if (existing.isPlatformDefault) {
      throw new RulesetValidationError(
        'The platform default ruleset cannot be deleted',
      );
    }

    const projectsUsing = await this.rulesetPort.listProjectsUsing(id);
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
