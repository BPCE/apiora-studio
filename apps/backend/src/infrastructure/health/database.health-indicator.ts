import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { sql } from 'drizzle-orm';

import type { HealthIndicatorResult } from '@nestjs/terminus';

import { getDb } from '@infrastructure/database/drizzle.client';

@Injectable()
export class DatabaseHealthIndicator {
  constructor(
    private readonly healthIndicatorService: HealthIndicatorService,
  ) {}

  async isHealthy(key: string): Promise<HealthIndicatorResult> {
    const indicator = this.healthIndicatorService.check(key);

    try {
      await getDb().execute(sql`select 1`);
      return indicator.up();
    } catch {
      return indicator.down();
    }
  }
}
