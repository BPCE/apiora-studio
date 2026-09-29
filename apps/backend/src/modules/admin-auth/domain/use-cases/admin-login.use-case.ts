import { Injectable } from '@nestjs/common';

import { normalizeEmail } from '@common/utils/normalize-email.util';
import { ConfigurationService } from '@infrastructure/config/configuration.service';
import { PasswordService } from '@infrastructure/security/password.service';
import { TokenService } from '@infrastructure/security/token.service';

import { InvalidAdminCredentialsError } from '../errors/admin-auth.error';

import type { AdminAuthResultModel } from '../models/admin-auth-result.model';
import type { AdminLoginModel } from '../models/admin-login.model';

@Injectable()
export class AdminLoginUseCase {
  constructor(
    private readonly configurationService: ConfigurationService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
  ) {}

  async execute(model: AdminLoginModel): Promise<AdminAuthResultModel> {
    const submittedEmail = normalizeEmail(model.email);
    const expectedEmail = normalizeEmail(this.configurationService.adminEmail);

    // Compare the password hash regardless of the email match to keep the response
    // time constant and avoid leaking which field was wrong.
    const isPasswordValid = await this.passwordService.compare(
      model.password,
      this.configurationService.adminPasswordHash,
    );

    if (submittedEmail !== expectedEmail || !isPasswordValid) {
      throw new InvalidAdminCredentialsError();
    }

    const token = this.tokenService.sign({
      role: 'admin',
      sub: expectedEmail,
      email: expectedEmail,
    });

    return { token };
  }
}
