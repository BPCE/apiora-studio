import { faker } from '@faker-js/faker';

import { slugify } from '@common/utils/slugify.util';

import type { PersistWorkspaceModel } from '@modules/workspace/domain/models/persist-workspace.model';

export const buildPersistWorkspaceModel = (
  overrides: Partial<PersistWorkspaceModel> = {},
): PersistWorkspaceModel => ({
  name: faker.company.name(),
  slug: slugify(faker.company.name()),
  email: faker.internet.email().toLowerCase(),
  passwordHash: faker.string.alphanumeric(60),
  status: 'active',
  ...overrides,
});
