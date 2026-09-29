import faker from 'faker';

import type { AdminLoginModel } from '@modules/admin-auth/domain/models/admin-login.model';

export const buildAdminLoginModel = (
  overrides: Partial<AdminLoginModel> = {},
): AdminLoginModel => ({
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password(12),
  ...overrides,
});
