import { Global, Module } from '@nestjs/common';
import { ACTIVE_RULESET_USAGE_PORT } from '@shared/tokens/port.tokens';

import { ActiveRulesetUsageAdapter } from './active-ruleset-usage.adapter';

@Global()
@Module({
  providers: [
    ActiveRulesetUsageAdapter,
    {
      provide: ACTIVE_RULESET_USAGE_PORT,
      useExisting: ActiveRulesetUsageAdapter,
    },
  ],
  exports: [ACTIVE_RULESET_USAGE_PORT],
})
export class DatabaseModule {}
