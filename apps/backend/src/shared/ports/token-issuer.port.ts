import type { AuthTokenPayload } from '../auth/auth-token.payload';

export interface TokenIssuerPort {
  sign(payload: AuthTokenPayload): string;
  verify(token: string): AuthTokenPayload;
}
