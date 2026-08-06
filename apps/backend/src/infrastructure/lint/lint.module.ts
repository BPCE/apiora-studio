import { Global, Module } from '@nestjs/common';

import { SPECTRAL_RUNNER_PORT } from '@infrastructure/tokens/port.tokens';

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
  ],
  exports: [SPECTRAL_RUNNER_PORT, RulesetCacheService],
})
export class LintModule {}
