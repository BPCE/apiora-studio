import { readJwtEmail, readJwtRole } from './jwt-role';

function token(payload: Record<string, unknown>): string {
  const header = btoa(JSON.stringify({ alg: 'HS256' }));
  const body = btoa(JSON.stringify(payload));
  return `${header}.${body}.sig`;
}

describe('jwt-role', () => {
  it('reads admin role and email', () => {
    const jwt = token({ role: 'admin', email: 'admin@apiora.studio' });
    expect(readJwtRole(jwt)).toBe('admin');
    expect(readJwtEmail(jwt)).toBe('admin@apiora.studio');
  });

  it('returns null for invalid tokens', () => {
    expect(readJwtRole('not-a-jwt')).toBeNull();
    expect(readJwtEmail('not-a-jwt')).toBeNull();
  });
});
