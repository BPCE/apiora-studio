import { isSpecRecord } from '../spec-record';

export function convertNullableToOas3(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => convertNullableToOas3(entry));
  }
  if (!isSpecRecord(value)) {
    return value;
  }

  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    next[key] = convertNullableToOas3(entry);
  }
  if (next['x-nullable'] === true) {
    next['nullable'] = true;
    delete next['x-nullable'];
  }
  return next;
}

export function convertNullableToSwagger2(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((entry) => convertNullableToSwagger2(entry));
  }
  if (!isSpecRecord(value)) {
    return value;
  }

  const next: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    next[key] = convertNullableToSwagger2(entry);
  }
  if (next['nullable'] === true) {
    next['x-nullable'] = true;
    delete next['nullable'];
  }
  return next;
}
