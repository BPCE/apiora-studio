import { assertSafeModelingGraph } from './modeling-graph-safety';

export function isSpecRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function cloneSpecValue<T>(value: T): T {
  assertSafeModelingGraph(value);
  const copies = new WeakMap<object, unknown>();
  return copy(value) as T;

  function copy(node: unknown): unknown {
    if (!node || typeof node !== 'object') return node;
    if (node instanceof Date) return node.toJSON();
    if (copies.has(node)) return copies.get(node);
    if (Array.isArray(node)) {
      const result: unknown[] = [];
      copies.set(node, result);
      for (const child of node) result.push(copy(child));
      return result;
    }
    const result: Record<string, unknown> = {};
    copies.set(node, result);
    for (const [key, child] of Object.entries(node)) {
      Object.defineProperty(result, key, {
        value: copy(child),
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
    return result;
  }
}

export function readSpecString(value: unknown): string {
  return value == null ? '' : String(value).trim();
}

export function readSpecStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const items = value.map((entry) => readSpecString(entry)).filter((entry) => entry.length > 0);
  return items.length > 0 ? items : undefined;
}
