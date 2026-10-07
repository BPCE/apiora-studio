import faker from 'faker';

import { slugify } from '@common/utils/slugify.util';

import type { PersistWorkspaceModel } from '@modules/workspace/domain/models/persist-workspace.model';

export const buildPersistWorkspaceModel = (
  overrides: Partial<PersistWorkspaceModel> = {},
): PersistWorkspaceModel => ({
  name: faker.company.companyName(),
  slug: slugify(faker.company.companyName()),
  email: faker.internet.email().toLowerCase(),
  passwordHash: faker.random.alphaNumeric(60),
  status: 'active',
  ...overrides,
});
