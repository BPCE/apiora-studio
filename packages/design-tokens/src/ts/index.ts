export type { ApioraTokens, ColorScale, ThemeMode } from './tokens.types';
export { APIORA_TOKENS } from './tokens.data';

/** CSS custom property name for a semantic token key (e.g. primary-500). */
export function cssVar(token: string): string {
  return `var(--apiora-${token})`;
}
