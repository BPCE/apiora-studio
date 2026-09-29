import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import { InvalidAdminCredentialsError } from '@modules/admin-auth/domain/errors/admin-auth.error';
import { buildAdminLoginModel } from '@modules/admin-auth/domain/models/__fixtures__/admin-login-model.fixture';
import { AdminLoginUseCase } from '@modules/admin-auth/domain/use-cases/admin-login.use-case';

import type { ConfigurationService } from '@infrastructure/config/configuration.service';
import type { PasswordService } from '@infrastructure/security/password.service';
import type { TokenService } from '@infrastructure/security/token.service';

describe('[UNIT] AdminLoginUseCase', () => {
  let useCase: AdminLoginUseCase;
  const configurationService = mock<ConfigurationService>({
    adminEmail: 'admin@apiora.studio',
    adminPasswordHash: 'expected-bcrypt-hash',
  });
  const passwordService: MockProxy<PasswordService> = mock<PasswordService>();
  const tokenService: MockProxy<TokenService> = mock<TokenService>();

  beforeEach(() => {
    mockReset(passwordService);
    mockReset(tokenService);

    useCase = new AdminLoginUseCase(
      configurationService,
      passwordService,
      tokenService,
    );
  });

  it('returns a signed admin token when both email and password match', async () => {
    const model = buildAdminLoginModel({
      email: '  Admin@Apiora.STUDIO ',
      password: 'plain-admin-password',
    });
    const payload = {
      role: 'admin' as const,
      sub: 'admin@apiora.studio',
      email: 'admin@apiora.studio',
    };
    passwordService.compare
      .calledWith(model.password, configurationService.adminPasswordHash)
      .mockResolvedValue(true);
    tokenService.sign.calledWith(payload).mockReturnValue('signed-admin-jwt');

    const result = await useCase.execute(model);

    expect(passwordService.compare.mock.calls).toEqual([
      [model.password, configurationService.adminPasswordHash],
    ]);
    expect(tokenService.sign.mock.calls).toEqual([[payload]]);
    expect(result).toEqual({ token: 'signed-admin-jwt' });
  });

  it('throws when the email does not match (even if password compares true)', async () => {
    const model = buildAdminLoginModel({
      email: 'someone-else@apiora.studio',
      password: 'plain-admin-password',
    });
    passwordService.compare
      .calledWith(model.password, configurationService.adminPasswordHash)
      .mockResolvedValue(true);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidAdminCredentialsError,
    );
    expect(tokenService.sign.mock.calls).toHaveLength(0);
  });

  it('throws when the password does not match', async () => {
    const model = buildAdminLoginModel({
      email: 'admin@apiora.studio',
      password: 'wrong',
    });
    passwordService.compare
      .calledWith(model.password, configurationService.adminPasswordHash)
      .mockResolvedValue(false);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidAdminCredentialsError,
    );
    expect(tokenService.sign.mock.calls).toHaveLength(0);
  });

  it('always calls bcrypt.compare to keep response time constant (anti enumeration)', async () => {
    const model = buildAdminLoginModel({
      email: 'unknown@apiora.studio',
      password: 'whatever',
    });
    passwordService.compare
      .calledWith(model.password, configurationService.adminPasswordHash)
      .mockResolvedValue(true);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidAdminCredentialsError,
    );

    expect(passwordService.compare.mock.calls).toEqual([
      [model.password, configurationService.adminPasswordHash],
    ]);
  });
});
