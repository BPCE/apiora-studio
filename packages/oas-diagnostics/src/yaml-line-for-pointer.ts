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

const findMapKeyLine = (
  lines: string[],
  searchFrom: number,
  parentIndent: number,
  segment: string,
): { line: number; indent: number } | null => {
  const keyPattern = new RegExp(
    `^(\\s*)(?:${escapeRegExp(segment)}|"${escapeRegExp(segment)}"|'${escapeRegExp(segment)}')\\s*:`,
  );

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

    return { line: lineIndex, indent };
  }

  return null;
};

const findSequenceItemLine = (
  lines: string[],
  searchFrom: number,
  parentIndent: number,
  targetIndex: number,
): { line: number; indent: number } | null => {
  let dashIndex = 0;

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
      return { line: lineIndex, indent };
    }

    dashIndex += 1;
  }

  return null;
};

const findRefPointerUnder = (
  lines: string[],
  fromLine: number,
  parentIndent: number,
): string | null => {
  for (let lineIndex = fromLine + 1; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? '';
    if (!line.trim()) {
      continue;
    }

    const indent = (line.match(/^(\s*)/)?.[1] ?? '').length;
    if (indent <= parentIndent) {
      break;
    }

    const refMatch = line.match(/^\s*\$ref:\s*['"]?(#[^'"#\s]+)['"]?\s*$/);
    if (refMatch?.[1]) {
      return refMatch[1];
    }
  }

  return null;
};

const locatePointer = (
  lines: string[],
  jsonPointer: string,
  visitedRefs: Set<string>,
): number | null => {
  const segments = pointerToSegments(jsonPointer);
  if (!segments.length) {
    return null;
  }

  let searchFrom = 0;
  let parentIndent = -1;
  let matchLine: number | null = null;

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index]!;
    const isIndex = /^\d+$/.test(segment);

    let next = findMapKeyLine(lines, searchFrom, parentIndent, segment);
    if (!next && isIndex) {
      next = findSequenceItemLine(lines, searchFrom, parentIndent, Number(segment));
    }

    if (!next && matchLine != null) {
      const refPointer = findRefPointerUnder(lines, matchLine, parentIndent);
      if (refPointer && !visitedRefs.has(refPointer)) {
        visitedRefs.add(refPointer);
        const refLine = locatePointer(lines, refPointer, visitedRefs);
        if (refLine != null) {
          const refIndent = (lines[refLine]?.match(/^(\s*)/)?.[1] ?? '').length;
          matchLine = refLine;
          parentIndent = refIndent;
          searchFrom = refLine + 1;
          index -= 1;
          continue;
        }
      }
    }

    if (!next) {
      // Inline enum/array values, or unresolved $ref tails: keep deepest match.
      if (matchLine != null) {
        return matchLine;
      }
      return null;
    }

    matchLine = next.line;
    parentIndent = next.indent;
    searchFrom = matchLine + 1;
  }

  return matchLine;
};

/**
 * Best-effort 0-based line index for a JSON Pointer in YAML source text.
 * Follows local `$ref` targets (e.g. `#/components/schemas/Problem`) so lint
 * paths that Spectral resolved through refs still map to an editor line.
 */
export const yamlLineForPointer = (
  rawYamlOrLines: string | readonly string[],
  jsonPointer: string,
): number | null => {
  if (!jsonPointer || jsonPointer === '#') {
    return null;
  }

  const lines =
    typeof rawYamlOrLines === 'string'
      ? rawYamlOrLines
        ? rawYamlOrLines.split(/\r?\n/)
        : []
      : rawYamlOrLines;

  if (lines.length === 0) {
    return null;
  }

  return locatePointer(lines as string[], jsonPointer, new Set());
};
