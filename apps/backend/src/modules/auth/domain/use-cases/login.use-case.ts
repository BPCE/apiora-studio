import { Inject, Injectable } from '@nestjs/common';
import {
  PASSWORD_HASHER_PORT,
  TOKEN_ISSUER_PORT,
  WORKSPACE_PORT,
} from '@shared/tokens/port.tokens';

import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';
import type { TokenIssuerPort } from '@shared/ports/token-issuer.port';

import { normalizeEmail } from '@common/utils/normalize-email.util';

import {
  InvalidCredentialsError,
  WorkspaceBlockedError,
} from '../errors/auth.error';

import type { WorkspacePort } from '@modules/workspace/domain/ports/workspace.port';
import type { AuthResultModel } from '../models/auth-result.model';
import type { LoginModel } from '../models/login.model';

@Injectable()
export class LoginUseCase {
  constructor(
    @Inject(WORKSPACE_PORT) private readonly workspacePort: WorkspacePort,
    @Inject(PASSWORD_HASHER_PORT)
    private readonly passwordHasher: PasswordHasherPort,
    @Inject(TOKEN_ISSUER_PORT)
    private readonly tokenIssuer: TokenIssuerPort,
  ) {}

  async execute(model: LoginModel): Promise<AuthResultModel> {
    const normalizedEmail = normalizeEmail(model.email);

    const workspace = await this.workspacePort.findByEmail(normalizedEmail);
    if (!workspace) {
      throw new InvalidCredentialsError();
    }

    const isPasswordValid = await this.passwordHasher.compare(
      model.password,
      workspace.passwordHash,
    );
    if (!isPasswordValid) {
      throw new InvalidCredentialsError();
    }

    if (workspace.status !== 'active') {
      throw new WorkspaceBlockedError();
    }

    const token = this.tokenIssuer.sign({
      role: 'workspace',
      sub: workspace.id,
      email: workspace.email,
      slug: workspace.slug,
      name: workspace.name,
    });

    return { token };
  }
}
