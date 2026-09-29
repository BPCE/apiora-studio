import { Module } from '@nestjs/common';

import { SecurityModule } from '@infrastructure/security/security.module';

import { AdminAuthController } from './api/controllers/admin-auth.controller';
import { AdminLoginUseCase } from './domain/use-cases/admin-login.use-case';

@Module({
  imports: [SecurityModule],
  controllers: [AdminAuthController],
  providers: [AdminLoginUseCase],
})
export class AdminAuthModule {}
