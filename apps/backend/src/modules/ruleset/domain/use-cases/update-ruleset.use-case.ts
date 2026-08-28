import { Inject, Injectable } from '@nestjs/common';

import { slugify } from '@common/utils/slugify.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import {
  RulesetConflictError,
  RulesetNotFoundError,
} from '@modules/ruleset/domain/errors/ruleset.error';
import { importRulesetFromSource } from '@modules/ruleset/domain/services/import-ruleset-from-source';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetDetailModel } from '../models/ruleset.model';
import type { UpdateRulesetModel } from '../models/update-ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class UpdateRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    private readonly configurationService: ConfigurationService,
  ) {}

  async execute(
    id: string,
    model: UpdateRulesetModel,
  ): Promise<RulesetDetailModel> {
    const existing = await this.rulesetPort.findById(id);
    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    let nextSlug: string | undefined;
    if (model.name !== undefined && model.name !== existing.name) {
      nextSlug = await this.resolveUniqueSlug(
        slugify(model.name) || existing.slug,
        id,
      );
    }

    let nextContent: string | undefined;
    let nextStorageKey: string | undefined;
    if (model.sourceUrl !== undefined) {
      const imported = await importRulesetFromSource({
        rulesetId: id,
        storageRoot: this.configurationService.storageRoot,
        sourceUrl: model.sourceUrl,
        ref: model.ref,
      });
      nextContent = imported.content;
      nextStorageKey = imported.storageKey;
    }

    const updated = await this.rulesetPort.update(id, {
      name: model.name,
      slug: nextSlug,
      description: model.description,
      storageKey: nextStorageKey,
    });

    if (!updated) {
      throw new RulesetNotFoundError(id);
    }

    const content =
      nextContent ?? (await this.storagePort.readText(updated.storageKey));

    return { ...updated, content };
  }

  private async resolveUniqueSlug(
    base: string,
    excludeId: string,
  ): Promise<string> {
    let candidate = base;
    let suffix = 2;

    while (true) {
      const clash = await this.rulesetPort.findBySlug(candidate);
      if (!clash || clash.id === excludeId) {
        return candidate;
      }
      candidate = `${base}-${suffix}`;
      suffix += 1;
      if (suffix > 1000) {
        throw new RulesetConflictError(
          `Unable to allocate a unique slug for "${base}"`,
        );
      }
    }
  }
}
