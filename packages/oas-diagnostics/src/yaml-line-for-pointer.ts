const escapeRegExp = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const decodeJsonPointerSegment = (segment: string): string =>
  segment.replace(/~1/g, '/').replace(/~0/g, '~');

const pointerToSegments = (pointer: string): string[] => {
  if (!pointer || pointer === '#' || pointer === '#/') {
    return [];
  }

  const normalized = pointer.startsWith('#/')
    ? pointer.slice(2)
    : pointer.replace(/^\//, '');

  return normalized
    .split('/')
    .filter(Boolean)
    .map(decodeJsonPointerSegment);
};

/**
 * Best-effort 0-based line index for a JSON Pointer in YAML source text.
 * Used to attach editor positions to Spectral or structural check results.
 */
export const yamlLineForPointer = (
  rawYaml: string,
  jsonPointer: string,
): number | null => {
  if (!rawYaml || !jsonPointer || jsonPointer === '#') {
    return null;
  }

  const segments = pointerToSegments(jsonPointer);
  if (!segments.length) {
    return null;
  }

  const lines = rawYaml.split('\n');
  let searchFrom = 0;
  let parentIndent = -1;
  let matchLine: number | null = null;

  for (const segment of segments) {
    const isIndex = /^\d+$/.test(segment);

    if (isIndex) {
      const targetIndex = Number(segment);
      let dashIndex = 0;
      matchLine = null;

      for (let lineIndex = searchFrom; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex] ?? '';
        const dashMatch = line.match(/^(\s*)-/);
        if (!dashMatch) {
          continue;
        }

        const indent = dashMatch[1]?.length ?? 0;
        if (parentIndent >= 0 && indent <= parentIndent) {
          break;
        }

        if (dashIndex === targetIndex) {
          matchLine = lineIndex;
          parentIndent = indent;
          break;
        }

        dashIndex += 1;
      }
    } else {
      const keyPattern = new RegExp(`^(\\s*)${escapeRegExp(segment)}\\s*:`);
      matchLine = null;

      for (let lineIndex = searchFrom; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex] ?? '';
        const keyMatch = line.match(keyPattern);
        if (!keyMatch) {
          continue;
        }

        const indent = keyMatch[1]?.length ?? 0;
        if (parentIndent >= 0 && indent <= parentIndent) {
          continue;
        }

        matchLine = lineIndex;
        parentIndent = indent;
        break;
      }
    }

    if (matchLine == null) {
      return null;
    }

    searchFrom = matchLine + 1;
  }

  return matchLine;
};
