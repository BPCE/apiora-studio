import { faker } from '@faker-js/faker';

import type { CreateWorkspaceModel } from '@modules/workspace/domain/models/create-workspace.model';

export const buildCreateWorkspaceModel = (
  overrides: Partial<CreateWorkspaceModel> = {},
): CreateWorkspaceModel => ({
  name: faker.company.name(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 }),
  ...overrides,
});
