import { SetMetadata } from '@nestjs/common';

import { JWT_ROLE_KEY } from './jwt-role.metadata';

export const Workspace = (): MethodDecorator & ClassDecorator =>
  SetMetadata(JWT_ROLE_KEY, 'workspace');
