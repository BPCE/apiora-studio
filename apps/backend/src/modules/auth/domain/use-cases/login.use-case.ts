import { Inject, Injectable } from '@nestjs/common';

import { normalizeEmail } from '@common/utils/normalize-email.util';
import { PasswordService } from '@infrastructure/security/password.service';
import { TokenService } from '@infrastructure/security/token.service';
import { WORKSPACE_PORT } from '@infrastructure/tokens/port.tokens';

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
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
  ) {}

  async execute(model: LoginModel): Promise<AuthResultModel> {
    const normalizedEmail = normalizeEmail(model.email);

    const workspace = await this.workspacePort.findByEmail(normalizedEmail);
    if (!workspace) {
      throw new InvalidCredentialsError();
    }

    const isPasswordValid = await this.passwordService.compare(
      model.password,
      workspace.passwordHash,
    );
    if (!isPasswordValid) {
      throw new InvalidCredentialsError();
    }

    if (workspace.status !== 'active') {
      throw new WorkspaceBlockedError();
    }

    const token = this.tokenService.sign({
      role: 'workspace',
      sub: workspace.id,
      email: workspace.email,
      slug: workspace.slug,
      name: workspace.name,
    });

    return { token };
  }
}
