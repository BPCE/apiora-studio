import { Controller, Get, Optional } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { HealthCheck, HealthCheckService } from '@nestjs/terminus';

import type { HealthCheckResult } from '@nestjs/terminus';

import { API_VERSION } from '@common/consts/api.const';
import { Public } from '@infrastructure/security/decorators';

import { resolveAppVersion } from './app-version';
import { DatabaseHealthIndicator } from './database.health-indicator';
import { StorageHealthIndicator } from './storage.health-indicator';

export type AppVersionResponse = {
  service: 'backend';
  version: string;
};

@Controller({ path: 'health', version: API_VERSION })
@ApiTags('Health')
@Public()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
    @Optional() private readonly storage?: StorageHealthIndicator,
  ) {}

  @Get('live')
  @HealthCheck()
  @ApiOperation({ summary: 'Check that the API process is running' })
  @ApiOkResponse({ description: 'The API process is running' })
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({
    summary: 'Check required PostgreSQL and S3 storage connectivity',
  })
  @ApiOkResponse({ description: 'The API is ready to serve traffic' })
  @ApiServiceUnavailableResponse({
    description: 'A required storage dependency is unavailable',
  })
  ready(): Promise<HealthCheckResult> {
    const storage = this.storage;
    return this.health.check([
      () => this.database.isHealthy('database'),
      ...(storage?.enabled ? [() => storage.isHealthy()] : []),
    ]);
  }

  @Get('version')
  @ApiOperation({ summary: 'Return the backend release version' })
  @ApiOkResponse({
    description: 'Backend service name and semver from the release',
  })
  version(): AppVersionResponse {
    return {
      service: 'backend',
      version: resolveAppVersion(),
    };
  }
}
