import { mock, mockReset } from 'jest-mock-extended';

import type { AppConfigPort } from '@shared/ports/app-config.port';
import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';
import type { TokenIssuerPort } from '@shared/ports/token-issuer.port';
import type { MockProxy } from 'jest-mock-extended';

import { InvalidAdminCredentialsError } from '@modules/admin-auth/domain/errors/admin-auth.error';
import { buildAdminLoginModel } from '@modules/admin-auth/domain/models/__fixtures__/admin-login-model.fixture';
import { AdminLoginUseCase } from '@modules/admin-auth/domain/use-cases/admin-login.use-case';

describe('[UNIT] AdminLoginUseCase', () => {
  let useCase: AdminLoginUseCase;
  const appConfig = mock<AppConfigPort>({
    adminEmail: 'admin@apiora.studio',
    adminPasswordHash: 'expected-bcrypt-hash',
  });
  const passwordHasher: MockProxy<PasswordHasherPort> =
    mock<PasswordHasherPort>();
  const tokenIssuer: MockProxy<TokenIssuerPort> = mock<TokenIssuerPort>();

  beforeEach(() => {
    mockReset(passwordHasher);
    mockReset(tokenIssuer);

    useCase = new AdminLoginUseCase(appConfig, passwordHasher, tokenIssuer);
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
    passwordHasher.compare
      .calledWith(model.password, appConfig.adminPasswordHash)
      .mockResolvedValue(true);
    tokenIssuer.sign.calledWith(payload).mockReturnValue('signed-admin-jwt');

    const result = await useCase.execute(model);

    expect(passwordHasher.compare.mock.calls).toEqual([
      [model.password, appConfig.adminPasswordHash],
    ]);
    expect(tokenIssuer.sign.mock.calls).toEqual([[payload]]);
    expect(result).toEqual({ token: 'signed-admin-jwt' });
  });

  it('throws when the email does not match (even if password compares true)', async () => {
    const model = buildAdminLoginModel({
      email: 'someone-else@apiora.studio',
      password: 'plain-admin-password',
    });
    passwordHasher.compare
      .calledWith(model.password, appConfig.adminPasswordHash)
      .mockResolvedValue(true);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidAdminCredentialsError,
    );
    expect(tokenIssuer.sign.mock.calls).toHaveLength(0);
  });

  it('throws when the password does not match', async () => {
    const model = buildAdminLoginModel({
      email: 'admin@apiora.studio',
      password: 'wrong',
    });
    passwordHasher.compare
      .calledWith(model.password, appConfig.adminPasswordHash)
      .mockResolvedValue(false);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidAdminCredentialsError,
    );
    expect(tokenIssuer.sign.mock.calls).toHaveLength(0);
  });

  it('always calls bcrypt.compare to keep response time constant (anti enumeration)', async () => {
    const model = buildAdminLoginModel({
      email: 'unknown@apiora.studio',
      password: 'whatever',
    });
    passwordHasher.compare
      .calledWith(model.password, appConfig.adminPasswordHash)
      .mockResolvedValue(true);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidAdminCredentialsError,
    );

    expect(passwordHasher.compare.mock.calls).toEqual([
      [model.password, appConfig.adminPasswordHash],
    ]);
  });
});
