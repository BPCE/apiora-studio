import { Inject, Injectable } from '@nestjs/common';
import {
  RULESET_BUNDLE_PORT,
  RULESET_PORT,
  RULESET_VERSION_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import type { StoragePort } from '@shared/ports/storage.port';

import { RulesetNotFoundError } from '@modules/ruleset/domain/errors/ruleset.error';
import { readRulesetSource } from '@modules/ruleset/domain/helpers/ruleset-source-location';

import type { RulesetDetailModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';
import type {
  RulesetBundlePort,
  RulesetVersionPort,
} from '../ports/ruleset-version.port';

@Injectable()
export class GetRulesetUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
    @Inject(STORAGE_PORT) private readonly storagePort: StoragePort,
    @Inject(RULESET_VERSION_PORT) private readonly versions: RulesetVersionPort,
    @Inject(RULESET_BUNDLE_PORT) private readonly bundles: RulesetBundlePort,
  ) {}

  async execute(id: string): Promise<RulesetDetailModel> {
    const existing = await this.rulesetPort.findById(id);

    if (!existing) {
      throw new RulesetNotFoundError(id);
    }

    const version = await this.versions.activeForRuleset(id);
    let content: string;

    if (version) {
      // read() verifies the immutable object, manifest and complete dependency set.
      const bytes = await this.bundles.read(version);
      const bundle = JSON.parse(Buffer.from(bytes).toString('utf8')) as {
        manifest: { entry: string };
        files: Record<string, string>;
      };
      content = Buffer.from(
        bundle.files[bundle.manifest.entry],
        'base64',
      ).toString('utf8');
    } else {
      // Candidates which have not been activated still have their imported local source.
      content = await readRulesetSource(this.storagePort, existing.storageKey);
    }

    return { ...existing, activeVersionId: version?.id ?? null, content };
  }
}
