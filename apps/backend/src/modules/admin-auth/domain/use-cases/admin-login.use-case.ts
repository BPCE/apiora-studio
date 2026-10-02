import { Inject, Injectable } from '@nestjs/common';
import {
  APP_CONFIG_PORT,
  PASSWORD_HASHER_PORT,
  TOKEN_ISSUER_PORT,
} from '@shared/tokens/port.tokens';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';
import type { TokenIssuerPort } from '@shared/ports/token-issuer.port';

import { normalizeEmail } from '@common/utils/normalize-email.util';

import { InvalidAdminCredentialsError } from '../errors/admin-auth.error';

import type { AdminAuthResultModel } from '../models/admin-auth-result.model';
import type { AdminLoginModel } from '../models/admin-login.model';

@Injectable()
export class AdminLoginUseCase {
  constructor(
    @Inject(APP_CONFIG_PORT) private readonly appConfig: AppConfigPort,
    @Inject(PASSWORD_HASHER_PORT)
    private readonly passwordHasher: PasswordHasherPort,
    @Inject(TOKEN_ISSUER_PORT)
    private readonly tokenIssuer: TokenIssuerPort,
  ) {}

  async execute(model: AdminLoginModel): Promise<AdminAuthResultModel> {
    const submittedEmail = normalizeEmail(model.email);
    const expectedEmail = normalizeEmail(this.appConfig.adminEmail);

    // Compare the password hash regardless of the email match to keep the response
    // time constant and avoid leaking which field was wrong.
    const isPasswordValid = await this.passwordHasher.compare(
      model.password,
      this.appConfig.adminPasswordHash,
    );

    if (submittedEmail !== expectedEmail || !isPasswordValid) {
      throw new InvalidAdminCredentialsError();
    }

    const token = this.tokenIssuer.sign({
      role: 'admin',
      sub: expectedEmail,
      email: expectedEmail,
    });

    return { token };
  }
}
