import { inspectModelingYaml } from './modeling-yaml-safety';
import { isMap, isScalar, isSeq, parseDocument } from 'yaml';

export type ModelingYamlPath = (string | number)[];

export interface ModelingYamlOrderResult {
  yaml: string;
  parseMs: number;
  mutationMs: number;
  serializeMs: number;
}

/** Move the existing YAML nodes, preserving their metadata and every unrelated entry. */
export function reorderModelingYaml(
  source: string,
  path: ModelingYamlPath,
  from: string | number,
  to: string | number,
  studioUpdates: { path: ModelingYamlPath; value: unknown }[] = [],
): ModelingYamlOrderResult | null {
  if (from === to) return null;
  const started = performance.now();
  const document = parseDocument(source, { uniqueKeys: true });
  if (document.errors.length || !inspectModelingYaml(source, document).safe) return null;
  const parsed = performance.now();
  const parent = document.getIn(path, true);
  if (!isMap(parent) && !isSeq(parent)) return null;
  const keys: (string | number | null)[] = isMap(parent)
    ? parent.items.map((pair) => (isScalar(pair.key) ? String(pair.key.value) : null))
    : parent.items.map((_, index) => index);
  const fromIndex = keys.indexOf(isMap(parent) ? String(from) : from);
  const toIndex = keys.indexOf(isMap(parent) ? String(to) : to);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return null;

  // Moving an anchor behind an alias would make a valid document unreadable.
  if (isMap(parent)) {
    parent.items = moveItems(parent.items, fromIndex, toIndex);
  } else {
    parent.items = moveItems(parent.items, fromIndex, toIndex);
  }
  for (const update of studioUpdates) {
    if (document.hasIn(update.path)) document.setIn(update.path, update.value);
  }
  const mutated = performance.now();
  let yaml: string;
  try {
    yaml = document.toString({ lineWidth: 0, verifyAliasOrder: true });
  } catch {
    return null;
  }
  return {
    yaml,
    parseMs: parsed - started,
    mutationMs: mutated - parsed,
    serializeMs: performance.now() - mutated,
  };
}

/** Copy only ancestors of the reordered collection in the canonical JS projection. */
export function reorderModelingDocument(
  document: unknown,
  path: ModelingYamlPath,
  from: string | number,
  to: string | number,
): unknown {
  if (path.length) {
    const [key, ...rest] = path;
    if (Array.isArray(document) && typeof key === 'number') {
      const next = [...document];
      next[key] = reorderModelingDocument(next[key], rest, from, to);
      return next;
    }
    if (document && typeof document === 'object' && key !== undefined) {
      const record = document as Record<string, unknown>;
      return { ...record, [key]: reorderModelingDocument(record[key], rest, from, to) };
    }
    return document;
  }
  if (Array.isArray(document) && typeof from === 'number' && typeof to === 'number') {
    const next = [...document];
    const moved = next.splice(from, 1);
    next.splice(to, 0, ...moved);
    return next;
  }
  if (!document || typeof document !== 'object') return document;
  const entries = Object.entries(document);
  const fromIndex = entries.findIndex(([key]) => key === from);
  const toIndex = entries.findIndex(([key]) => key === to);
  if (fromIndex < 0 || toIndex < 0) return document;
  const moved = entries.splice(fromIndex, 1);
  entries.splice(toIndex, 0, ...moved);
  return Object.fromEntries(entries);
}

function moveItems<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const moved = next.splice(from, 1);
  next.splice(to, 0, ...moved);
  return next;
}
