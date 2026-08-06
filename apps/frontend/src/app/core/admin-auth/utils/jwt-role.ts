export type JwtRole = 'admin' | 'workspace';

interface JwtPayload {
  role?: string;
  email?: string;
}

function readJwtPayload(token: string): JwtPayload | null {
  try {
    const segment = token.split('.')[1];
    if (!segment) {
      return null;
    }
    return JSON.parse(atob(segment)) as JwtPayload;
  } catch {
    return null;
  }
}

export function readJwtRole(token: string): JwtRole | null {
  const role = readJwtPayload(token)?.role;
  if (role === 'admin' || role === 'workspace') {
    return role;
  }
  return null;
}

export function readJwtEmail(token: string): string | null {
  const email = readJwtPayload(token)?.email;
  return typeof email === 'string' && email.length > 0 ? email : null;
}
