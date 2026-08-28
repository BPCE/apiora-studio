import { Inject, Injectable } from '@nestjs/common';

import { buildRulesetCatalogPrefix } from '@common/utils/ruleset-storage-key.util';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import {
  RulesetConflictError,
  RulesetNotFoundError,
  RulesetValidationError,
} from '@modules/ruleset/domain/errors/ruleset.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class DeleteRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(id: string): Promise<void> {
    const existing = await this.rulesetPort.findById(id);
    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    if (existing.isPlatformDefault) {
      throw new RulesetValidationError(
        'The platform default ruleset cannot be deleted',
      );
    }

    const usageCount = await this.rulesetPort.countProjectsUsing(id);
    if (usageCount > 0) {
      throw new RulesetConflictError(
        `Ruleset is still selected by ${usageCount} project(s)`,
      );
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
