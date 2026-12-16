import { assertSafeModelingGraph } from './modeling-graph-safety';
/** Ephemeral projection provenance. Symbols survive form spreads but never enter persisted JSON. */
export const MODELING_SCHEMA_SOURCE = Symbol('modeling-schema-source');

export interface ModelingSchemaSource {
  schema: unknown;
  projection: unknown;
}

/** Apply only changes made to the projection, retaining unrepresented source keywords. */
export function preserveModelingSchema(source: unknown, baseline: unknown, next: unknown): unknown {
  assertSafeModelingGraph([source, baseline, next]);
  if (JSON.stringify(baseline) === JSON.stringify(next)) return source;
  if (Array.isArray(baseline) && Array.isArray(next)) {
    if (!Array.isArray(source) || baseline.length !== next.length) return next;
    return next.map((value, index) =>
      preserveModelingSchema(source[index], baseline[index], value),
    );
  }
  if (isRecord(source) && isRecord(baseline) && isRecord(next)) {
    const result = { ...source };
    for (const key of new Set([...Object.keys(baseline), ...Object.keys(next)])) {
      if (JSON.stringify(baseline[key]) === JSON.stringify(next[key])) continue;
      if (key === 'required' && Array.isArray(source[key])) {
        const before = Array.isArray(baseline[key]) ? (baseline[key] as unknown[]) : [];
        const after = Array.isArray(next[key]) ? (next[key] as unknown[]) : [];
        const removed = before.filter((value) => !after.includes(value));
        const retained = (source[key] as unknown[]).filter((value) => !removed.includes(value));
        const required = [...new Set([...retained, ...after])];
        if (required.length) result[key] = required;
        else delete result[key];
      } else if (!(key in next)) delete result[key];
      else
        Object.defineProperty(result, key, {
          value: preserveModelingSchema(source[key], baseline[key], next[key]),
          writable: true,
          enumerable: true,
          configurable: true,
        });
    }
    return result;
  }
  return next;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
