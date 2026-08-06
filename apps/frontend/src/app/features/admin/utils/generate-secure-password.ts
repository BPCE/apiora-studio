const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghjkmnpqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!@#$%&*-_+=';

const ALL = UPPER + LOWER + DIGITS + SYMBOLS;

function pickChar(pool: string): string {
  const index = crypto.getRandomValues(new Uint32Array(1))[0]! % pool.length;
  return pool.charAt(index);
}

function shuffle(values: string[]): string[] {
  const chars = [...values];
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars;
}

/** Generates a random password for one-time admin handoff (min. 12 chars). */
export function generateSecurePassword(length = 16): string {
  const size = Math.max(length, 12);
  const chars = [
    pickChar(UPPER),
    pickChar(LOWER),
    pickChar(DIGITS),
    pickChar(SYMBOLS),
  ];

  while (chars.length < size) {
    chars.push(pickChar(ALL));
  }

  return shuffle(chars).join('');
}
