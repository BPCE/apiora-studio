import { Inject, Injectable } from '@nestjs/common';

import { slugify } from '@common/utils/slugify.util';
import { RULESET_PORT, STORAGE_PORT } from '@infrastructure/tokens/port.tokens';
import {
  RulesetConflictError,
  RulesetNotFoundError,
} from '@modules/ruleset/domain/errors/ruleset.error';

import type { StoragePort } from '@infrastructure/storage/storage.port';
import type { RulesetDetailModel } from '../models/ruleset.model';
import type { UpdateRulesetModel } from '../models/update-ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class UpdateRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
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

    if (model.content !== undefined) {
      await this.storagePort.writeText(existing.storageKey, model.content);
    }

    const updated = await this.rulesetPort.update(id, {
      name: model.name,
      slug: nextSlug,
      description: model.description,
    });

    if (!updated) {
      throw new RulesetNotFoundError(id);
    }

    const content =
      model.content ?? (await this.storagePort.readText(updated.storageKey));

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
