import { randomUUID } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { slugify } from '@common/utils/slugify.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import { RulesetConflictError } from '@modules/ruleset/domain/errors/ruleset.error';
import { importRulesetFromSource } from '@modules/ruleset/domain/services/import-ruleset-from-source';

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
    const imported = await importRulesetFromSource({
      rulesetId: id,
      storageRoot: this.configurationService.storageRoot,
      sourceUrl: model.sourceUrl,
      ref: model.ref,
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
