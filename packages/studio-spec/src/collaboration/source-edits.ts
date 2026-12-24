export function changedText(
  before: string,
  after: string,
): { offset: number; before: string; after: string } {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  // UTF-8 transport must never receive a fragment split inside a surrogate pair.
  const splitsSurrogate = (text: string, index: number) =>
    index > 0 &&
    index < text.length &&
    /[\uD800-\uDBFF]/u.test(text[index - 1] ?? '') &&
    /[\uDC00-\uDFFF]/u.test(text[index] ?? '');
  if (splitsSurrogate(before, start) || splitsSurrogate(after, start)) start--;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  if (splitsSurrogate(before, endBefore) || splitsSurrogate(after, endAfter)) {
    endBefore++;
    endAfter++;
  }
  return {
    offset: start,
    before: before.slice(start, endBefore),
    after: after.slice(start, endAfter),
  };
}

export type Change = ReturnType<typeof changedText>;

// Domain adapters may return a complete string. Preserve unchanged lines between
// replacements. A change in line count is one contiguous, bounded splice.
export function changes(before: string, after: string): Change[] {
  const a = before.split('\n'),
    b = after.split('\n');
  if (a.length !== b.length) return [changedText(before, after)];
  let start = 0;
  const result: Change[] = [];
  for (const [i, line] of a.entries()) {
    const next = b[i];
    if (next !== undefined && next !== line) {
      const edit = changedText(line, next);
      result.push({ ...edit, offset: start + edit.offset });
    }
    start += line.length + 1;
  }
  return result.reverse();
}

export function boundary(source: string, offset: number) {
  return (
    Number.isSafeInteger(offset) &&
    offset >= 0 &&
    offset <= source.length &&
    !(
      offset > 0 &&
      /[\uD800-\uDBFF]/u.test(source[offset - 1] ?? '') &&
      /[\uDC00-\uDFFF]/u.test(source[offset] ?? '')
    )
  );
}
