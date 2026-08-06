import { SetMetadata } from '@nestjs/common';

import { JWT_ROLE_KEY } from './jwt-role.metadata';

export const Admin = (): MethodDecorator & ClassDecorator =>
  SetMetadata(JWT_ROLE_KEY, 'admin');
