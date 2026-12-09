import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';

import { ConfigurationService } from '@infrastructure/config/configuration.service';

@Injectable()
export class StorageHealthIndicator {
  constructor(
    private readonly health: HealthIndicatorService,
    private readonly client: S3Client,
    private readonly config: ConfigurationService,
  ) {}

  get enabled(): boolean {
    return this.config.storageBackend === 's3';
  }

  async isHealthy() {
    const indicator = this.health.check('storage');
    try {
      await this.client.send(
        new HeadBucketCommand({ Bucket: this.config.s3.bucket }),
      );
      return indicator.up();
    } catch {
      return indicator.down();
    }
  }
}
