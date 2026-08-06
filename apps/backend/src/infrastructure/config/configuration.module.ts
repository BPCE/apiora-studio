import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { ConfigurationService } from './configuration.service';
import { configSchema } from './validate-env';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Local/dev secrets. In test, Jest already loaded test/support/.env.test
      // (+ generated DATABASE_URL); do not pull .env.secrets over those values.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      envFilePath: ['.env.secrets', '.env'],
      validate: (env) => configSchema.parse(env),
    }),
  ],
  providers: [ConfigurationService],
  exports: [ConfigurationService],
})
export class ConfigurationModule {}
