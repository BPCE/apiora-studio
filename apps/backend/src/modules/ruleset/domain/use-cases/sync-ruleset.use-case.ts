import { Injectable } from '@nestjs/common';

import { RulesetCatalogueService } from '../services/ruleset-catalogue.service';

@Injectable()
export class SyncRulesetUseCase {
  constructor(private readonly catalogue: RulesetCatalogueService) {}

  execute(id: string, options: { gitToken?: string } = {}) {
    return this.catalogue.sync(id, options.gitToken);
  }
}
