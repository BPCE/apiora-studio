import { Inject, Injectable } from '@nestjs/common';
import { RULESET_PORT } from '@shared/tokens/port.tokens';

import { sortRulesetsForCatalogue } from '../helpers/sort-rulesets-for-catalogue';

import type { RulesetModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class ListRulesetsUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
  ) {}

  async execute(): Promise<RulesetModel[]> {
    return sortRulesetsForCatalogue(await this.rulesetPort.list());
  }
}
