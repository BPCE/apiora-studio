import { isMap, isNode, isScalar, visit } from 'yaml';
import type { Document } from 'yaml';

/** Only use a fresh parse of this exact source. Mutated Modeling AST offsets may be stale. */
export function stripStudioSourceRanges(text: string, document: Document): string {
  const root = document.contents;
  if (document.errors.length || !isMap(root)) return text;

  const removedAnchors = new Set<string>();
  const checkAliases = text.includes('&') && text.includes('*');
  const kept: string[] = [];
  let cursor = 0;
  let hasPublicKey = false;
  for (const pair of root.items) {
    const key = pair.key;
    const remove =
      isScalar(key) && typeof key.value === 'string' && key.value.startsWith('x-apiora-');
    // Never leave a public alias pointing to an anchor removed with private metadata.
    if (checkAliases && (remove || removedAnchors.size)) {
      let dangling = false;
      for (const part of [key, pair.value]) {
        if (!isNode(part)) continue;
        visit(part, {
          Value(_, node) {
            if (!node.anchor) return;
            if (remove) removedAnchors.add(node.anchor);
            else removedAnchors.delete(node.anchor);
          },
          Alias(_, node) {
            if (!remove && removedAnchors.has(node.source)) dangling = true;
          },
        });
      }
      if (dangling) return text;
    }
    const tokens = pair.srcToken?.start;
    if (!tokens) return text;
    // A flow separator belongs to the following entry. Keep it only between public entries.
    if (root.flow && (remove || !hasPublicKey)) {
      const comma = tokens.find((token) => token.type === 'comma');
      if (comma) {
        kept.push(text.slice(cursor, comma.offset));
        cursor = comma.offset + 1;
      }
    }
    if (!remove) {
      hasPublicKey = true;
      continue;
    }
    if (!key.range || !isNode(pair.value) || !pair.value.range) return text;
    // The scalar range excludes explicit key indicators, tags and anchors.
    const prefix = tokens.find(
      ({ type }) => type === 'explicit-key-ind' || type === 'tag' || type === 'anchor',
    );
    let start = prefix?.offset ?? key.range[0];
    let end = pair.value.range[1];
    if (!root.flow) {
      while (start > 0 && text[start - 1] === ' ') start--;
      // Collection and block scalar ranges may already include their final line break.
      if (text[end - 1] !== '\n') {
        const newline = text.indexOf('\n', end);
        end = newline < 0 ? text.length : newline + 1;
      }
    }
    if (start < cursor || end < start) return text;
    kept.push(text.slice(cursor, start));
    cursor = end;
  }
  // A trailing flow comma has its own token entry, without a corresponding AST pair.
  if (!hasPublicKey && root.srcToken?.type === 'flow-collection') {
    const trailing = root.srcToken.items[root.items.length];
    const comma = trailing?.start.find((token) => token.type === 'comma');
    if (comma) {
      kept.push(text.slice(cursor, comma.offset));
      cursor = comma.offset + 1;
    }
  }
  return cursor ? kept.join('') + text.slice(cursor) : text;
}
