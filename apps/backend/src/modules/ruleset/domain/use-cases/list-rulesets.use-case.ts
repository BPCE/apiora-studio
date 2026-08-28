import { Inject, Injectable } from '@nestjs/common';

import { RULESET_PORT } from '@infrastructure/tokens/port.tokens';

import type { RulesetModel } from '../models/ruleset.model';
import type { RulesetPort } from '../ports/ruleset.port';

@Injectable()
export class ListRulesetsUseCase {
  constructor(
    @Inject(RULESET_PORT) private readonly rulesetPort: RulesetPort,
  ) {}

  async execute(): Promise<RulesetModel[]> {
    return this.rulesetPort.list();
  }
}
