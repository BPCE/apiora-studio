import { cloneSpecValue, isSpecRecord } from '../spec-record';

export const PARAM_SCHEMA_KEYS = [
  'type',
  'format',
  'items',
  'default',
  'enum',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'maxLength',
  'minLength',
  'pattern',
  'maxItems',
  'minItems',
  'uniqueItems',
  'multipleOf',
] as const;

export function convertParameterToOas3(param: Record<string, unknown>): Record<string, unknown> {
  const next = cloneSpecValue(param);
  if (typeof next['$ref'] === 'string') {
    return next;
  }

  if (isSpecRecord(next['schema'])) {
    return next;
  }

  const schema: Record<string, unknown> = {};
  for (const key of PARAM_SCHEMA_KEYS) {
    if (key in next) {
      schema[key] = next[key];
      delete next[key];
    }
  }

  if (schema['type'] === 'file') {
    schema['type'] = 'string';
    schema['format'] = 'binary';
  }

  if (Object.keys(schema).length > 0) {
    next['schema'] = schema;
  }

  return next;
}

export function convertParameterToSwagger2(
  param: Record<string, unknown>,
): Record<string, unknown> {
  const next = cloneSpecValue(param);
  if (typeof next['$ref'] === 'string') {
    return next;
  }

  const schema = isSpecRecord(next['schema']) ? next['schema'] : null;
  if (!schema) {
    return next;
  }

  delete next['schema'];
  if (schema['format'] === 'binary' && (schema['type'] === 'string' || !schema['type'])) {
    next['type'] = 'file';
  } else {
    for (const key of PARAM_SCHEMA_KEYS) {
      if (key in schema) {
        next[key] = schema[key];
      }
    }
  }

  return next;
}

export function convertHeadersToOas3(headers: unknown): unknown {
  if (!isSpecRecord(headers)) {
    return headers;
  }
  const next: Record<string, unknown> = {};
  for (const [name, header] of Object.entries(headers)) {
    if (!isSpecRecord(header)) {
      next[name] = header;
      continue;
    }
    next[name] = convertParameterToOas3(header);
  }
  return next;
}

export function convertHeadersToSwagger2(headers: unknown): unknown {
  if (!isSpecRecord(headers)) {
    return headers;
  }
  const next: Record<string, unknown> = {};
  for (const [name, header] of Object.entries(headers)) {
    if (!isSpecRecord(header)) {
      next[name] = header;
      continue;
    }
    next[name] = convertParameterToSwagger2(header);
  }
  return next;
}

export function convertFormDataParamToSchema(
  param: Record<string, unknown>,
): Record<string, unknown> {
  const schema: Record<string, unknown> = {};
  for (const key of PARAM_SCHEMA_KEYS) {
    if (key in param) {
      schema[key] = cloneSpecValue(param[key]);
    }
  }
  if (param['type'] === 'file') {
    schema['type'] = 'string';
    schema['format'] = 'binary';
  }
  if (typeof param['description'] === 'string' && param['description']) {
    schema['description'] = param['description'];
  }
  return Object.keys(schema).length > 0 ? schema : { type: 'string' };
}

export function convertRootParametersToOas3(parameters: unknown): Record<string, unknown> {
  if (!isSpecRecord(parameters)) {
    return {};
  }
  const next: Record<string, unknown> = {};
  for (const [name, param] of Object.entries(parameters)) {
    next[name] = isSpecRecord(param) ? convertParameterToOas3(param) : param;
  }
  return next;
}

export function convertRootParametersToSwagger2(parameters: unknown): Record<string, unknown> {
  if (!isSpecRecord(parameters)) {
    return {};
  }
  const next: Record<string, unknown> = {};
  for (const [name, param] of Object.entries(parameters)) {
    next[name] = isSpecRecord(param) ? convertParameterToSwagger2(param) : param;
  }
  return next;
}
