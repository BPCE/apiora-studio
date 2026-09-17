import { cloneSpecValue, isSpecRecord } from './spec-record';

export const OAS3_SCHEMA_REF_PREFIX = '#/components/schemas/';
export const SWAGGER2_SCHEMA_REF_PREFIX = '#/definitions/';
export const OAS3_PARAMETER_REF_PREFIX = '#/components/parameters/';
export const SWAGGER2_PARAMETER_REF_PREFIX = '#/parameters/';
export const OAS3_RESPONSE_REF_PREFIX = '#/components/responses/';
export const SWAGGER2_RESPONSE_REF_PREFIX = '#/responses/';

const REF_REWRITES_TO_CANONICAL: Array<[string, string]> = [
  [SWAGGER2_SCHEMA_REF_PREFIX, OAS3_SCHEMA_REF_PREFIX],
  [SWAGGER2_PARAMETER_REF_PREFIX, OAS3_PARAMETER_REF_PREFIX],
  [SWAGGER2_RESPONSE_REF_PREFIX, OAS3_RESPONSE_REF_PREFIX],
];

const REF_REWRITES_TO_SWAGGER2: Array<[string, string]> = [
  [OAS3_SCHEMA_REF_PREFIX, SWAGGER2_SCHEMA_REF_PREFIX],
  [OAS3_PARAMETER_REF_PREFIX, SWAGGER2_PARAMETER_REF_PREFIX],
  [OAS3_RESPONSE_REF_PREFIX, SWAGGER2_RESPONSE_REF_PREFIX],
];

function rewriteRefString(ref: string, rewrites: Array<[string, string]>): string {
  for (const [from, to] of rewrites) {
    if (ref.startsWith(from)) {
      return `${to}${ref.slice(from.length)}`;
    }
  }
  return ref;
}

export function rewriteSpecRefs(value: unknown, rewrites: Array<[string, string]>): unknown {
  if (typeof value === 'string') {
    return rewriteRefString(value, rewrites);
  }

  if (Array.isArray(value)) {
    return value.map((entry) => rewriteSpecRefs(entry, rewrites));
  }

  if (!isSpecRecord(value)) {
    return value;
  }

  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    next[key] =
      key === '$ref' && typeof entry === 'string'
        ? rewriteRefString(entry, rewrites)
        : rewriteSpecRefs(entry, rewrites);
  }
  return next;
}

export function rewriteRefsToCanonical<T>(value: T): T {
  return rewriteSpecRefs(cloneSpecValue(value), REF_REWRITES_TO_CANONICAL) as T;
}

export function rewriteRefsToSwagger2<T>(value: T): T {
  return rewriteSpecRefs(cloneSpecValue(value), REF_REWRITES_TO_SWAGGER2) as T;
}
