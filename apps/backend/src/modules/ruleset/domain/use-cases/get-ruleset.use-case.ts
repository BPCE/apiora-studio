import { Inject, Injectable } from '@nestjs/common';

import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import { RulesetNotFoundError } from '@modules/ruleset/domain/errors/ruleset.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class GetRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(id: string): Promise<RulesetDetailModel> {
    const existing = await this.rulesetPort.findById(id);
    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    const content = await this.storagePort.readText(existing.storageKey);
    return { ...existing, content };
  }
}
