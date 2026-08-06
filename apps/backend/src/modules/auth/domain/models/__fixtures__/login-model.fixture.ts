import faker from 'faker';

import type { LoginModel } from '@modules/auth/domain/models/login.model';

export const buildLoginModel = (
  overrides: Partial<LoginModel> = {},
): LoginModel => ({
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password(12),
  ...overrides,
});
