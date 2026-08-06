import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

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
  providers: [PasswordService, TokenService, JwtAuthGuard],
  exports: [PasswordService, TokenService, JwtAuthGuard],
})
export class SecurityModule {}
