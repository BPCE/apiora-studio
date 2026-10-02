import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import type { AuthTokenPayload } from '@shared/auth/auth-token.payload';
import type { TokenIssuerPort } from '@shared/ports/token-issuer.port';

@Injectable()
export class TokenService implements TokenIssuerPort {
  constructor(private readonly jwtService: JwtService) {}

  sign(payload: AuthTokenPayload): string {
    return this.jwtService.sign(payload);
  }

  verify(token: string): AuthTokenPayload {
    return this.jwtService.verify<AuthTokenPayload>(token);
  }
}
