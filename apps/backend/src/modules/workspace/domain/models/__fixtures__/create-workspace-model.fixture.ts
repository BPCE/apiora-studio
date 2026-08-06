import faker from 'faker';

import type { CreateWorkspaceModel } from '@modules/workspace/domain/models/create-workspace.model';

export const buildCreateWorkspaceModel = (
  overrides: Partial<CreateWorkspaceModel> = {},
): CreateWorkspaceModel => ({
  name: faker.company.companyName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password(12),
  ...overrides,
});
