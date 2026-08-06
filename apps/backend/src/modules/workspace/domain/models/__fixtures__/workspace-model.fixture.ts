import faker from 'faker';

import { slugify } from '@common/utils/slugify.util';

import type { WorkspaceModel } from '@modules/workspace/domain/models/workspace.model';

export const buildWorkspaceModel = (
  overrides: Partial<WorkspaceModel> = {},
): WorkspaceModel => ({
  id: faker.datatype.uuid(),
  name: faker.company.companyName(),
  slug: slugify(faker.company.companyName()),
  email: faker.internet.email().toLowerCase(),
  passwordHash: faker.random.alphaNumeric(60),
  status: 'active',
  createdAt: faker.date.past(),
  updatedAt: faker.date.recent(),
  ...overrides,
});
