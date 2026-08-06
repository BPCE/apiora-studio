import { normalizeEmail } from '@common/utils/normalize-email.util';

describe('[UNIT] normalizeEmail', () => {
  it('lowercases the email', () => {
    expect(normalizeEmail('User@Example.COM')).toBe('user@example.com');
  });

  it('trims leading and trailing whitespace', () => {
    expect(normalizeEmail('  user@example.com  ')).toBe('user@example.com');
  });

  it('trims and lowercases together', () => {
    expect(normalizeEmail('  User@Example.COM  ')).toBe('user@example.com');
  });

  it('returns an already-normalized email unchanged', () => {
    expect(normalizeEmail('user@example.com')).toBe('user@example.com');
  });

  it('returns an empty string for whitespace-only input', () => {
    expect(normalizeEmail('   ')).toBe('');
  });
});
