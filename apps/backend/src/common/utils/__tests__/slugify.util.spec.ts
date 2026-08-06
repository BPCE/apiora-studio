import { slugify } from '@common/utils/slugify.util';

describe('[UNIT] slugify', () => {
  it('lowercases the value', () => {
    expect(slugify('ACME')).toBe('acme');
  });

  it('replaces spaces with single hyphens', () => {
    expect(slugify('Acme Corp')).toBe('acme-corp');
  });

  it('collapses consecutive non-alphanumeric characters into one hyphen', () => {
    expect(slugify('Acme   Corp!!! 2025')).toBe('acme-corp-2025');
  });

  it('trims surrounding whitespace', () => {
    expect(slugify('   Acme   ')).toBe('acme');
  });

  it('strips leading and trailing hyphens', () => {
    expect(slugify('--Acme--')).toBe('acme');
  });

  it('transliterates accents and strips punctuation', () => {
    expect(slugify('Café & Co.')).toBe('cafe-co');
  });

  it('transliterates common accented characters', () => {
    expect(slugify('Àêë îï ôö ùû ç')).toBe('aee-ii-oo-uu-c');
  });

  it('transliterates common ligatures', () => {
    expect(slugify('Œuf et encyclopædia')).toBe('oeuf-et-encyclopaedia');
  });

  it('returns an empty string when input has no alphanumeric characters', () => {
    expect(slugify('---')).toBe('');
    expect(slugify('   ')).toBe('');
  });

  it('keeps existing digits', () => {
    expect(slugify('Workspace 42')).toBe('workspace-42');
  });
});
