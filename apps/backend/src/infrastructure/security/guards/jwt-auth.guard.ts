import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import {
  IS_PUBLIC_KEY,
  JWT_ROLE_KEY,
} from '@infrastructure/security/decorators';
import { TokenService } from '@infrastructure/security/token.service';

import type { AuthenticatedRequest } from '@infrastructure/security/authenticated-request.type';
import type { RequiredJwtRole } from '@infrastructure/security/decorators';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokenService: TokenService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredRole = this.reflector.getAllAndOverride<RequiredJwtRole>(
      JWT_ROLE_KEY,
      [context.getHandler(), context.getClass()],
    );

    const request = context.switchToHttp().getRequest<Request>();
    const token = extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedException(
        'Missing or invalid Authorization header',
      );
    }

    let payload;
    try {
      payload = this.tokenService.verify(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    if (requiredRole && payload.role !== requiredRole) {
      throw new ForbiddenException(`This route requires role: ${requiredRole}`);
    }

    (request as AuthenticatedRequest).jwt = payload;
    return true;
  }
}

const extractBearerToken = (request: Request): string | null => {
  const header = request.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  return header.slice('Bearer '.length).trim() || null;
};
