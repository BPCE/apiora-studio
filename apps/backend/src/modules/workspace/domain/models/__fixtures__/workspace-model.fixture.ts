import { faker } from '@faker-js/faker';

import { slugify } from '@common/utils/slugify.util';

import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';

export const buildWorkspaceModel = (
  overrides: Partial<WorkspaceModel> = {},
): WorkspaceModel => ({
  id: faker.string.uuid(),
  name: faker.company.name(),
  slug: slugify(faker.company.name()),
  email: faker.internet.email().toLowerCase(),
  passwordHash: faker.string.alphanumeric(60),
  status: 'active',
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});
