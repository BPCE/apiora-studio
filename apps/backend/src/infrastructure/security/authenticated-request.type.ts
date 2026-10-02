import type { AuthTokenPayload } from '@shared/auth/auth-token.payload';
import type { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  jwt: AuthTokenPayload;
}
