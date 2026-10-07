import { mock, mockReset } from 'jest-mock-extended';

import type { PasswordHasherPort } from '@shared/ports/password-hasher.port';
import type { MockProxy } from 'jest-mock-extended';

import { slugify } from '@common/utils/slugify.util';
import {
  WorkspaceNameAlreadyExistsError,
  WorkspaceSlugAlreadyExistsError,
} from '@modules/workspace/domain/errors/workspace.error';
import { buildCreateWorkspaceModel } from '@modules/workspace/domain/models/__fixtures__/create-workspace-model.fixture';
import { buildWorkspaceModel } from '@modules/workspace/domain/models/__fixtures__/workspace-model.fixture';
import { CreateWorkspaceUseCase } from '@modules/workspace/domain/use-cases/create-workspace.use-case';

import type { WorkspacePort } from '@modules/workspace/domain/ports/workspace.port';

describe('[UNIT] CreateWorkspaceUseCase - create workspace', () => {
  let useCase: CreateWorkspaceUseCase;
  const workspacePort: MockProxy<WorkspacePort> = mock<WorkspacePort>();
  const passwordHasher: MockProxy<PasswordHasherPort> =
    mock<PasswordHasherPort>();

  beforeEach(() => {
    mockReset(workspacePort);
    mockReset(passwordHasher);
    useCase = new CreateWorkspaceUseCase(workspacePort, passwordHasher);
  });

  it('normalizes email, slugifies name, hashes password and persists the workspace', async () => {
    const model = buildCreateWorkspaceModel({
      name: 'Acme Corp',
      email: '  Owner@Acme.COM ',
      password: 'plain-password',
    });
    const hashed = 'hashed-password';
    const slug = slugify(model.name);
    const persistModel = {
      name: 'Acme Corp',
      slug,
      email: 'owner@acme.com',
      passwordHash: hashed,
      status: 'active' as const,
    };
    const createdWorkspace = buildWorkspaceModel({
      ...persistModel,
    });

    workspacePort.findByName.calledWith(model.name).mockResolvedValue(null);
    workspacePort.findBySlug.calledWith(slug).mockResolvedValue(null);
    passwordHasher.hash.calledWith(model.password).mockResolvedValue(hashed);
    workspacePort.create
      .calledWith(persistModel)
      .mockResolvedValue(createdWorkspace);

    const result = await useCase.execute(model);

    expect(workspacePort.findByName.mock.calls).toEqual([[model.name]]);
    expect(workspacePort.findBySlug.mock.calls).toEqual([[slug]]);
    expect(passwordHasher.hash.mock.calls).toEqual([[model.password]]);
    expect(workspacePort.create.mock.calls).toEqual([[persistModel]]);
    expect(result).toEqual(createdWorkspace);
  });

  it('throws when name already exists, before hashing or persisting', async () => {
    const model = buildCreateWorkspaceModel();
    workspacePort.findByName
      .calledWith(model.name)
      .mockResolvedValue(buildWorkspaceModel({ name: model.name }));

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      WorkspaceNameAlreadyExistsError,
    );
    expect(workspacePort.findBySlug.mock.calls).toHaveLength(0);
    expect(passwordHasher.hash.mock.calls).toHaveLength(0);
    expect(workspacePort.create.mock.calls).toHaveLength(0);
  });

  it('throws when slug already exists, before hashing or persisting', async () => {
    const model = buildCreateWorkspaceModel({ name: 'Acme Corp' });
    const slug = slugify(model.name);
    workspacePort.findByName.calledWith(model.name).mockResolvedValue(null);
    workspacePort.findBySlug
      .calledWith(slug)
      .mockResolvedValue(buildWorkspaceModel({ slug }));

    await expect(useCase.execute(model)).rejects.toBeInstanceOf(
      WorkspaceSlugAlreadyExistsError,
    );
    expect(passwordHasher.hash.mock.calls).toHaveLength(0);
    expect(workspacePort.create.mock.calls).toHaveLength(0);
  });
});
