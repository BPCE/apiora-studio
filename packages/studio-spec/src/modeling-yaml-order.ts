import { ModelingYamlDocument } from './modeling-yaml-document';
import { isMap, isSeq } from 'yaml';

export type ModelingYamlPath = (string | number)[];

export interface ModelingYamlOrderResult {
  yaml: string;
  yamlDocument: ModelingYamlDocument;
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
  snapshot?: ModelingYamlDocument,
): ModelingYamlOrderResult | null {
  if (from === to) return null;
  const started = Date.now();
  let current: ModelingYamlDocument;
  try {
    current = snapshot?.source === source ? snapshot : ModelingYamlDocument.parse(source);
  } catch {
    return null;
  }
  const document = current.fork();
  const parsed = Date.now();
  const parent = document.getIn(path, true);
  if (!isMap(parent) && !isSeq(parent)) return null;
  const keys: (string | number | null)[] = isMap(parent)
    ? parent.items.map((pair) => String(pair.key))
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
  const mutated = Date.now();
  let yaml: string;
  try {
    yaml = document.toString({ lineWidth: 0, verifyAliasOrder: true });
  } catch {
    return null;
  }
  return {
    yaml,
    yamlDocument: ModelingYamlDocument.fromMutation(yaml, document),
    parseMs: parsed - started,
    mutationMs: mutated - parsed,
    serializeMs: Date.now() - mutated,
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
