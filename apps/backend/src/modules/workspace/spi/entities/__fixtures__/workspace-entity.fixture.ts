import { faker } from '@faker-js/faker';

import { slugify } from '@common/utils/slugify.util';

import type {
  CreateWorkspaceEntity,
  WorkspaceEntity,
} from '@modules/workspace/spi/entities/workspace.entity';

export const buildWorkspaceEntity = (
  overrides: Partial<WorkspaceEntity> = {},
): WorkspaceEntity => ({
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

export const buildCreateWorkspaceEntity = (
  overrides: Partial<CreateWorkspaceEntity> = {},
): CreateWorkspaceEntity => ({
  name: faker.company.name(),
  slug: slugify(faker.company.name()),
  email: faker.internet.email().toLowerCase(),
  passwordHash: faker.string.alphanumeric(60),
  status: 'active',
  ...overrides,
});
