import { Global, Module } from '@nestjs/common';
import { RULESET_CACHE_PORT } from '@shared/tokens/port.tokens';

import { RulesetCacheService } from './ruleset-cache.service';

@Global()
@Module({
  providers: [
    RulesetCacheService,
    { provide: RULESET_CACHE_PORT, useExisting: RulesetCacheService },
  ],
  exports: [RULESET_CACHE_PORT, RulesetCacheService],
})
export class LintModule {}
