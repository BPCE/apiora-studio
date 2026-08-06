export type JwtRole = 'admin' | 'workspace';

export interface WorkspaceJwtPayload {
  role: 'workspace';
  sub: string;
  email: string;
  slug: string;
  name: string;
}

export interface AdminJwtPayload {
  role: 'admin';
  sub: string;
  email: string;
}

export type JwtPayload = WorkspaceJwtPayload | AdminJwtPayload;
