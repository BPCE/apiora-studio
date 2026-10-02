export type AuthTokenRole = 'admin' | 'workspace';

export interface WorkspaceAuthTokenPayload {
  role: 'workspace';
  sub: string;
  email: string;
  slug: string;
  name: string;
}

export interface AdminAuthTokenPayload {
  role: 'admin';
  sub: string;
  email: string;
}

export type AuthTokenPayload =
  | WorkspaceAuthTokenPayload
  | AdminAuthTokenPayload;
