import { mock, mockReset } from 'jest-mock-extended';

import type { MockProxy } from 'jest-mock-extended';

import {
  InvalidCredentialsError,
  WorkspaceBlockedError,
} from '@modules/auth/domain/errors/auth.error';
import { buildLoginModel } from '@modules/auth/domain/models/__fixtures__/login-model.fixture';
import { LoginUseCase } from '@modules/auth/domain/use-cases/login.use-case';
import { buildWorkspaceModel } from '@modules/workspace/domain/models/__fixtures__/workspace-model.fixture';

import type { PasswordService } from '@infrastructure/security/password.service';
import type { TokenService } from '@infrastructure/security/token.service';
import type { WorkspacePort } from '@modules/workspace/domain/ports/workspace.port';

describe('[UNIT] LoginUseCase - login workspace', () => {
  let useCase: LoginUseCase;
  const workspacePort: MockProxy<WorkspacePort> = mock<WorkspacePort>();
  const passwordService: MockProxy<PasswordService> = mock<PasswordService>();
  const tokenService: MockProxy<TokenService> = mock<TokenService>();

  beforeEach(() => {
    mockReset(workspacePort);
    mockReset(passwordService);
    mockReset(tokenService);

    useCase = new LoginUseCase(workspacePort, passwordService, tokenService);
  });

  it('returns a signed token when credentials are valid', async () => {
    const model = buildLoginModel({
      email: '  User@Acme.COM ',
      password: 'plain-password',
    });
    const normalizedEmail = 'user@acme.com';
    const workspace = buildWorkspaceModel({
      email: normalizedEmail,
      passwordHash: 'stored-hash',
    });
    const token = 'signed-jwt';
    const payload = {
      role: 'workspace' as const,
      sub: workspace.id,
      email: workspace.email,
      slug: workspace.slug,
      name: workspace.name,
    };

    workspacePort.findByEmail
      .calledWith(normalizedEmail)
      .mockResolvedValue(workspace);
    passwordService.compare
      .calledWith(model.password, workspace.passwordHash)
      .mockResolvedValue(true);
    tokenService.sign.calledWith(payload).mockReturnValue(token);

    const result = await useCase.execute(model);

    expect(workspacePort.findByEmail.mock.calls).toEqual([[normalizedEmail]]);
    expect(passwordService.compare.mock.calls).toEqual([
      [model.password, workspace.passwordHash],
    ]);
    expect(tokenService.sign.mock.calls).toEqual([[payload]]);
    expect(result).toEqual({ token });
  });

  it('throws InvalidCredentialsError when workspace is not found', async () => {
    const model = buildLoginModel({ email: '  User@Acme.COM ' });
    workspacePort.findByEmail
      .calledWith('user@acme.com')
      .mockResolvedValue(null);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(passwordService.compare.mock.calls).toHaveLength(0);
    expect(tokenService.sign.mock.calls).toHaveLength(0);
  });

  it('throws InvalidCredentialsError when password does not match', async () => {
    const model = buildLoginModel({
      email: '  User@Acme.COM ',
      password: 'wrong',
    });
    const workspace = buildWorkspaceModel({
      email: 'user@acme.com',
      passwordHash: 'stored-hash',
    });
    workspacePort.findByEmail
      .calledWith('user@acme.com')
      .mockResolvedValue(workspace);
    passwordService.compare
      .calledWith(model.password, workspace.passwordHash)
      .mockResolvedValue(false);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(tokenService.sign.mock.calls).toHaveLength(0);
  });

  it('throws WorkspaceBlockedError when credentials are valid but workspace is blocked', async () => {
    const model = buildLoginModel({
      email: '  User@Acme.COM ',
      password: 'plain-password',
    });
    const workspace = buildWorkspaceModel({
      email: 'user@acme.com',
      passwordHash: 'stored-hash',
      status: 'archived',
    });

    workspacePort.findByEmail
      .calledWith('user@acme.com')
      .mockResolvedValue(workspace);
    passwordService.compare
      .calledWith(model.password, workspace.passwordHash)
      .mockResolvedValue(true);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      WorkspaceBlockedError,
    );
    expect(tokenService.sign.mock.calls).toHaveLength(0);
  });

  it('throws InvalidCredentialsError when password does not match a blocked workspace', async () => {
    const model = buildLoginModel({
      email: '  User@Acme.COM ',
      password: 'wrong',
    });
    const workspace = buildWorkspaceModel({
      email: 'user@acme.com',
      passwordHash: 'stored-hash',
      status: 'archived',
    });

    workspacePort.findByEmail
      .calledWith('user@acme.com')
      .mockResolvedValue(workspace);
    passwordService.compare
      .calledWith(model.password, workspace.passwordHash)
      .mockResolvedValue(false);

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
    expect(tokenService.sign.mock.calls).toHaveLength(0);
  });
});
