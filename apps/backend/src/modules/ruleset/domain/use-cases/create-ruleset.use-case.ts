import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { buildRulesetStorageKey } from '@common/utils/ruleset-storage-key.util';
import { slugify } from '@common/utils/slugify.util';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import { RulesetConflictError } from '@modules/ruleset/domain/errors/ruleset.error';
import { fetchRulesetYamlFromSource } from '@modules/ruleset/domain/services/fetch-ruleset-yaml-from-source';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { CreateRulesetModel } from '../models/create-ruleset.model';
import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class CreateRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
  ) {}

  async execute(model: CreateRulesetModel): Promise<RulesetDetailModel> {
    const content = await fetchRulesetYamlFromSource({
      sourceUrl: model.sourceUrl,
      ref: model.ref,
    });

    const id = randomUUID();
    const slug = await this.resolveUniqueSlug(slugify(model.name) || 'ruleset');
    const storageKey = buildRulesetStorageKey(id);

    await this.storagePort.writeText(storageKey, content);

    try {
      const created = await this.rulesetPort.insert({
        id,
        name: model.name,
        slug,
        description: model.description,
        source: 'uploaded',
        isPlatformDefault: false,
        storageKey,
      });

      return { ...created, content };
    } catch (error) {
      await this.storagePort.delete(storageKey).catch(() => undefined);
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
