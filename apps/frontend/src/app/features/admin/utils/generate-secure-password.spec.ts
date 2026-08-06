import { generateSecurePassword } from './generate-secure-password';

describe('generateSecurePassword', () => {
  it('returns a password with at least 12 characters', () => {
    const password = generateSecurePassword();
    expect(password.length).toBeGreaterThanOrEqual(12);
  });

  it('includes mixed character classes', () => {
    const password = generateSecurePassword(16);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%&*\-_+=]/);
  });
});
