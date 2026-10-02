import { Global, Module } from '@nestjs/common';
import {
  RULESET_CACHE_PORT,
  SPECTRAL_RUNNER_PORT,
} from '@shared/tokens/port.tokens';

import { RulesetCacheService } from './ruleset-cache.service';
import { SpectralRunnerAdapter } from './spectral-runner.adapter';

@Global()
@Module({
  providers: [
    RulesetCacheService,
    SpectralRunnerAdapter,
    {
      provide: SPECTRAL_RUNNER_PORT,
      useExisting: SpectralRunnerAdapter,
    },
    {
      provide: RULESET_CACHE_PORT,
      useExisting: RulesetCacheService,
    },
  ],
  exports: [SPECTRAL_RUNNER_PORT, RULESET_CACHE_PORT, RulesetCacheService],
})
export class LintModule {}
