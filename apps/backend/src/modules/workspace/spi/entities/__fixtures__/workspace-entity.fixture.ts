import faker from 'faker';

import { slugify } from '@common/utils/slugify.util';

import type {
  CreateWorkspaceEntity,
  WorkspaceEntity,
} from '@modules/workspace/spi/entities/workspace.entity';

export const buildWorkspaceEntity = (
  overrides: Partial<WorkspaceEntity> = {},
): WorkspaceEntity => ({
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

export const buildCreateWorkspaceEntity = (
  overrides: Partial<CreateWorkspaceEntity> = {},
): CreateWorkspaceEntity => ({
  name: faker.company.companyName(),
  slug: slugify(faker.company.companyName()),
  email: faker.internet.email().toLowerCase(),
  passwordHash: faker.random.alphaNumeric(60),
  status: 'active',
  ...overrides,
});
