import { S3Client } from '@aws-sdk/client-s3';
import { Global, Module } from '@nestjs/common';
import {
  RULESET_BUNDLE_PORT,
  SPEC_SNAPSHOT_PORT,
  STORAGE_INITIALIZATION_LOCK_PORT,
  STORAGE_PORT,
} from '@shared/tokens/port.tokens';

import { ConfigurationModule } from '@infrastructure/config/configuration.module';
import { ConfigurationService } from '@infrastructure/config/configuration.service';

import { LocalFsStorageAdapter } from './local-fs-storage.adapter';
import { PostgresStorageInitializationLock } from './postgres-storage-initialization-lock';
import { S3RulesetBundleAdapter } from './s3-ruleset-bundle.adapter';
import { S3SpecSnapshotAdapter } from './s3-spec-snapshot.adapter';
import { S3StorageAdapter } from './s3-storage.adapter';

@Global()
@Module({
  imports: [ConfigurationModule],
  providers: [
    LocalFsStorageAdapter,
    {
      provide: STORAGE_INITIALIZATION_LOCK_PORT,
      useClass: PostgresStorageInitializationLock,
    },
    {
      provide: S3Client,
      inject: [ConfigurationService],
      useFactory: (config: ConfigurationService) =>
        new S3Client({
          ...config.s3,
          maxAttempts: 3,
          requestChecksumCalculation: 'WHEN_REQUIRED',
          responseChecksumValidation: 'WHEN_REQUIRED',
          requestHandler: { connectionTimeout: 3000, requestTimeout: 10000 },
        }),
    },
    {
      provide: SPEC_SNAPSHOT_PORT,
      inject: [S3Client, ConfigurationService],
      useFactory: (client: S3Client, config: ConfigurationService) =>
        new S3SpecSnapshotAdapter(client, config.s3.bucket),
    },
    {
      provide: RULESET_BUNDLE_PORT,
      inject: [S3Client, ConfigurationService],
      useFactory: (client: S3Client, config: ConfigurationService) =>
        new S3RulesetBundleAdapter(client, config.s3.bucket),
    },
    {
      provide: STORAGE_PORT,
      inject: [S3Client, ConfigurationService, LocalFsStorageAdapter],
      useFactory: (
        client: S3Client,
        config: ConfigurationService,
        local: LocalFsStorageAdapter,
      ) =>
        config.storageBackend === 's3'
          ? new S3StorageAdapter(client, config.s3.bucket)
          : local,
    },
  ],
  exports: [
    STORAGE_INITIALIZATION_LOCK_PORT,
    STORAGE_PORT,
    SPEC_SNAPSHOT_PORT,
    RULESET_BUNDLE_PORT,
    S3Client,
  ],
})
export class StorageModule {
  constructor(private readonly client: S3Client) {}

  onModuleDestroy() {
    this.client.destroy();
  }
}
