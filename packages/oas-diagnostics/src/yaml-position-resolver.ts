import { isAlias, isMap, isNode, isScalar, isSeq, parseDocument } from 'yaml';
import type { Document, Node, YAMLMap } from 'yaml';

export type YamlPositionResolver = (pointer: string) => number | null;

interface MapEntry {
  node: Node | null;
  offset: number | undefined;
}

/** Decode an RFC 6901 pointer, including URI fragments, without discarding empty keys. */
const segmentsForPointer = (pointer: string): string[] | null => {
  let value = pointer;
  if (value.startsWith('#')) {
    try {
      value = decodeURIComponent(value.slice(1));
    } catch {
      return null;
    }
  }
  if (value === '') return [];
  if (!value.startsWith('/') || /~(?:[^01]|$)/.test(value)) return null;
  return value
    .slice(1)
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
};

/** One source-bound AST and line index per operation; never resolves external resources. */
export const createYamlPositionResolver = (
  source: string,
  parsed?: Document,
): YamlPositionResolver => {
  const document = parsed ?? parseDocument(source);
  const starts = [0];
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\n') starts.push(index + 1);
  }
  const maps = new WeakMap<YAMLMap, Map<string, MapEntry>>();
  const entries = (map: YAMLMap): Map<string, MapEntry> => {
    let indexed = maps.get(map);
    if (!indexed) {
      indexed = new Map();
      for (const pair of map.items) {
        const keyNode = isAlias(pair.key) ? pair.key.resolve(document) : pair.key;
        if (!isScalar(keyNode)) continue;
        const key = String(keyNode.value);
        // Invalid duplicate keys keep the first source occurrence, as the old resolver did.
        if (!indexed.has(key)) {
          indexed.set(key, {
            node: isNode(pair.value) ? pair.value : null,
            offset: isNode(pair.key) ? pair.key.range?.[0] : undefined,
          });
        }
      }
      maps.set(map, indexed);
    }
    return indexed;
  };
  const lineForOffset = (offset: number | undefined): number | null => {
    if (offset === undefined) return null;
    let low = 0;
    let high = starts.length;
    while (low + 1 < high) {
      const middle = Math.floor((low + high) / 2);
      if (starts[middle]! <= offset) low = middle;
      else high = middle;
    }
    return low;
  };

  return (pointer) => {
    let segments = segmentsForPointer(pointer);
    if (!segments?.length) return null;
    let node = document.contents;
    let offset: number | undefined;
    let index = 0;
    const aliases = new Set<Node>();
    const refs = new Set<string>();
    while (index < segments.length) {
      if (isAlias(node)) {
        if (aliases.has(node)) break;
        aliases.add(node);
        node = node.resolve(document) ?? null;
        continue;
      }
      const segment = segments[index]!;
      let child: MapEntry | undefined;
      if (isMap(node)) child = entries(node).get(segment);
      else if (isSeq(node) && /^(0|[1-9]\d*)$/.test(segment)) {
        const item = node.items[Number(segment)];
        if (isNode(item)) child = { node: item, offset: item.range?.[0] };
      }
      if (child) {
        offset = child.offset ?? offset;
        node = child.node;
        index += 1;
        aliases.clear();
        continue;
      }
      if (isMap(node)) {
        const ref = entries(node).get('$ref')?.node;
        if (
          isScalar(ref) &&
          typeof ref.value === 'string' &&
          ref.value.startsWith('#') &&
          !refs.has(ref.value)
        ) {
          const target = segmentsForPointer(ref.value);
          if (target) {
            refs.add(ref.value);
            segments = [...target, ...segments.slice(index)];
            index = 0;
            node = document.contents;
            continue;
          }
        }
      }
      break;
    }
    return lineForOffset(offset);
  };
};
