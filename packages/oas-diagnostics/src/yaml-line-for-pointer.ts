import { createYamlPositionResolver } from './yaml-position-resolver';

/** Best-effort zero-based source line; use one resolver for a batch of diagnostics. */
export const yamlLineForPointer = (
  rawYamlOrLines: string | readonly string[],
  jsonPointer: string,
): number | null => {
  if (!jsonPointer || jsonPointer === '#') return null;
  const source = typeof rawYamlOrLines === 'string' ? rawYamlOrLines : rawYamlOrLines.join('\n');
  if (!source) return null;
  return createYamlPositionResolver(source)(jsonPointer);
};
