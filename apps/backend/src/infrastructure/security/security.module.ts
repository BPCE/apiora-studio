import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import {
  PASSWORD_HASHER_PORT,
  TOKEN_ISSUER_PORT,
} from '@shared/tokens/port.tokens';

import type { JwtSignOptions } from '@nestjs/jwt';

import { ConfigurationService } from '@infrastructure/config/configuration.service';

import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigurationService],
      useFactory: (config: ConfigurationService) => ({
        secret: config.jwtSecret,
        signOptions: {
          expiresIn: config.jwtExpiresIn as JwtSignOptions['expiresIn'],
        },
      }),
    }),
  ],
  providers: [
    PasswordService,
    TokenService,
    JwtAuthGuard,
    {
      provide: PASSWORD_HASHER_PORT,
      useExisting: PasswordService,
    },
    {
      provide: TOKEN_ISSUER_PORT,
      useExisting: TokenService,
    },
  ],
  exports: [
    PasswordService,
    TokenService,
    JwtAuthGuard,
    PASSWORD_HASHER_PORT,
    TOKEN_ISSUER_PORT,
  ],
})
export class SecurityModule {}
