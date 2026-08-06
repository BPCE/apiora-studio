import { Global, Module } from '@nestjs/common';

import { ConfigurationModule } from '@infrastructure/config/configuration.module';
import { STORAGE_PORT } from '@infrastructure/tokens/port.tokens';

import { LocalFsStorageAdapter } from './local-fs-storage.adapter';

@Global()
@Module({
  imports: [ConfigurationModule],
  providers: [
    LocalFsStorageAdapter,
    {
      provide: STORAGE_PORT,
      useExisting: LocalFsStorageAdapter,
    },
  ],
  exports: [STORAGE_PORT],
})
export class StorageModule {}
