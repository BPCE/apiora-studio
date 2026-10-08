import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_CONFIG_PORT } from '@shared/tokens/port.tokens';

import { ConfigurationService } from './configuration.service';
import { parseAppConfig } from './validate-env';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Local/dev secrets. In test, Jest already loaded test/support/.env.test
      // (+ generated DATABASE_URL); do not pull .env.secrets over those values.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      envFilePath: ['.env.secrets', '.env'],
      validate: (env) =>
        parseAppConfig(env) as unknown as Record<string, unknown>,
    }),
  ],
  providers: [
    ConfigurationService,
    {
      provide: APP_CONFIG_PORT,
      useExisting: ConfigurationService,
    },
  ],
  exports: [ConfigurationService, APP_CONFIG_PORT],
})
export class ConfigurationModule {}
