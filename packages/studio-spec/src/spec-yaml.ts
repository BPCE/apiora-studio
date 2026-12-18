import { CORE_SCHEMA, load } from 'js-yaml';

import { isSpecRecord } from './spec-record';

export function readSpecDocument(
  source: string,
  schema: 'core' | 'default',
): Record<string, unknown> | null {
  try {
    const value: unknown = load(source, schema === 'core' ? { schema: CORE_SCHEMA } : undefined);
    return isSpecRecord(value) ? value : null;
  } catch {
    return null;
  }
}
