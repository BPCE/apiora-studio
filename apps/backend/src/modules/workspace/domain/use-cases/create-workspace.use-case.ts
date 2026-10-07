import { Inject, Injectable } from '@nestjs/common';
import {
  PASSWORD_HASHER_PORT,
  WORKSPACE_PORT,
} from '@shared/tokens/port.tokens';

import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';

import { normalizeEmail } from '@common/utils/normalize-email.util';
import { slugify } from '@common/utils/slugify.util';

import {
  WorkspaceNameAlreadyExistsError,
  WorkspaceSlugAlreadyExistsError,
} from '../errors/workspace.error';

import type { CreateWorkspaceModel } from '../models/create-workspace.model';
import type { WorkspaceModel } from '../models/workspace.model';
import type { WorkspacePort } from '../ports/workspace.port';

@Injectable()
export class CreateWorkspaceUseCase {
  constructor(
    @Inject(WORKSPACE_PORT) private readonly workspacePort: WorkspacePort,
    @Inject(PASSWORD_HASHER_PORT)
    private readonly passwordHasher: PasswordHasherPort,
  ) {}

  async execute(model: CreateWorkspaceModel): Promise<WorkspaceModel> {
    const normalizedEmail = normalizeEmail(model.email);
    const slug = slugify(model.name);

    const existingByName = await this.workspacePort.findByName(model.name);
    if (existingByName) {
      throw new WorkspaceNameAlreadyExistsError(model.name);
    }

    const existingBySlug = await this.workspacePort.findBySlug(slug);
    if (existingBySlug) {
      throw new WorkspaceSlugAlreadyExistsError(slug);
    }

    const passwordHash = await this.passwordHasher.hash(model.password);

    return this.workspacePort.create({
      name: model.name,
      slug,
      email: normalizedEmail,
      passwordHash,
      status: 'active',
    });
  }
}
