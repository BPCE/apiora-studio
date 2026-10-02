import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { mock, mockReset } from 'jest-mock-extended';

import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { AuthTokenPayload } from '@shared/auth/auth-token.payload';
import type { MockProxy } from 'jest-mock-extended';

import {
  IS_PUBLIC_KEY,
  JWT_ROLE_KEY,
} from '@infrastructure/security/decorators';
import { JwtAuthGuard } from '@infrastructure/security/guards/jwt-auth.guard';

import type { TokenService } from '@infrastructure/security/token.service';

type JwtAuthGuardTestRequest = {
  headers: Record<string, string | undefined>;
  jwt?: AuthTokenPayload;
};

const buildContext = (
  authorizationHeader: string | undefined,
): {
  context: ExecutionContext;
  request: JwtAuthGuardTestRequest;
} => {
  const request: JwtAuthGuardTestRequest = {
    headers: { authorization: authorizationHeader },
  };
  const handler = () => undefined;
  class TestController {}
  const httpContext = mock<ReturnType<ExecutionContext['switchToHttp']>>();
  httpContext.getRequest.mockReturnValue(request);

  const context = mock<ExecutionContext>();
  context.switchToHttp.mockReturnValue(httpContext);
  context.getHandler.mockReturnValue(handler);
  context.getClass.mockReturnValue(TestController);

  return { context, request };
};

const mockRouteMetadata = (
  reflector: MockProxy<Reflector>,
  options: { isPublic?: boolean; requiredRole?: 'admin' | 'workspace' },
) => {
  reflector.getAllAndOverride.mockImplementation((key) => {
    if (key === IS_PUBLIC_KEY) {
      return options.isPublic;
    }
    if (key === JWT_ROLE_KEY) {
      return options.requiredRole;
    }
    return undefined;
  });
};

describe('[UNIT] JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  const reflector: MockProxy<Reflector> = mock<Reflector>();
  const tokenService: MockProxy<TokenService> = mock<TokenService>();

  beforeEach(() => {
    mockReset(reflector);
    mockReset(tokenService);
    guard = new JwtAuthGuard(reflector, tokenService);
  });

  it('allows the request when the route is marked public', () => {
    mockRouteMetadata(reflector, { isPublic: true });
    const { context } = buildContext(undefined);

    expect(guard.canActivate(context)).toBe(true);
    expect(tokenService.verify.mock.calls).toHaveLength(0);
  });

  it('throws 401 when a private route has no Authorization header', () => {
    mockRouteMetadata(reflector, {});
    const { context } = buildContext(undefined);

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('throws 401 when Authorization header does not start with Bearer', () => {
    mockRouteMetadata(reflector, {});
    const { context } = buildContext('Basic some-token');

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
  });

  it('throws 401 when the token is invalid or expired', () => {
    mockRouteMetadata(reflector, {});
    tokenService.verify.calledWith('bad-token').mockImplementation(() => {
      throw new Error('jwt expired');
    });
    const { context } = buildContext('Bearer bad-token');

    expect(() => guard.canActivate(context)).toThrow(UnauthorizedException);
    expect(tokenService.verify.mock.calls).toEqual([['bad-token']]);
  });

  it('throws 403 when the token role does not match the required role', () => {
    mockRouteMetadata(reflector, { requiredRole: 'admin' });
    tokenService.verify.calledWith('valid-workspace-token').mockReturnValue({
      role: 'workspace',
      sub: 'workspace-id',
      email: 'user@apiora.studio',
      slug: 'my-ws',
      name: 'My Workspace',
    });
    const { context } = buildContext('Bearer valid-workspace-token');

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
    expect(tokenService.verify.mock.calls).toEqual([['valid-workspace-token']]);
  });

  it('attaches the payload to the request and returns true when the token role matches', () => {
    mockRouteMetadata(reflector, { requiredRole: 'workspace' });
    const payload: AuthTokenPayload = {
      role: 'workspace',
      sub: 'workspace-id',
      email: 'user@apiora.studio',
      slug: 'my-ws',
      name: 'My Workspace',
    };
    tokenService.verify
      .calledWith('valid-workspace-token')
      .mockReturnValue(payload);
    const { context, request } = buildContext('Bearer valid-workspace-token');

    expect(guard.canActivate(context)).toBe(true);
    expect(tokenService.verify.mock.calls).toEqual([['valid-workspace-token']]);
    expect(request.jwt).toEqual(payload);
  });

  it('allows any valid token on a private route without role metadata', () => {
    mockRouteMetadata(reflector, {});
    const payload: AuthTokenPayload = {
      role: 'admin',
      sub: 'admin@apiora.studio',
      email: 'admin@apiora.studio',
    };
    tokenService.verify
      .calledWith('valid-admin-token')
      .mockReturnValue(payload);
    const { context, request } = buildContext('Bearer valid-admin-token');

    expect(guard.canActivate(context)).toBe(true);
    expect(tokenService.verify.mock.calls).toEqual([['valid-admin-token']]);
    expect(request.jwt).toEqual(payload);
  });
});
