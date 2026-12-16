import { LintJobAdapter } from '@apiora/lint-persistence';
import { Injectable, Logger } from '@nestjs/common';

import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { getDb } from '@infrastructure/database/drizzle.client';

/** Optional observation only: never updates project state or replaces a primary request. */
@Injectable()
export class ShadowLintProducerService {
  private readonly logger = new Logger(ShadowLintProducerService.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<unknown>;

  constructor(private readonly config: ConfigurationService) {}

  onModuleInit() {
    if (!this.config.shadowEngineId || !this.config.shadowProjectIds.length)
      return;

    this.timer = setInterval(() => {
      void this.processOnce();
    }, 5000);
    this.timer.unref();
  }

  processOnce(): Promise<unknown> {
    const engineId = this.config.shadowEngineId;

    if (!engineId || !this.config.shadowProjectIds.length)
      return Promise.resolve(0);

    return (this.running ??= new LintJobAdapter(getDb())
      .enqueueShadows(engineId, 25, this.config.shadowProjectIds)
      .catch((error) =>
        this.logger.error('Shadow lint requests deferred', error),
      )
      .finally(() => {
        this.running = undefined;
      }));
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.running;
  }
}
