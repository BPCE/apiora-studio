import {
  createParamDecorator,
  InternalServerErrorException,
} from '@nestjs/common';

import type { ExecutionContext } from '@nestjs/common';

import type { AuthenticatedRequest } from '@infrastructure/security/authenticated-request.type';

export const WorkspaceId = createParamDecorator(
  (_data: unknown, context: ExecutionContext): string => {
    const request = context
      .switchToHttp()
      .getRequest<Partial<AuthenticatedRequest>>();

    const payload = request.jwt;
    if (!payload) {
      throw new InternalServerErrorException(
        '@WorkspaceId() used on a route without @Workspace() guard',
      );
    }

    if (payload.role !== 'workspace') {
      throw new InternalServerErrorException(
        '@WorkspaceId() used on a non-workspace route',
      );
    }

    return payload.sub;
  },
);
