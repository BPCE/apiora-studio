import { detectSpecIdentity, type SpecIdentity } from '@apiora/oas-parser';

import { prepareOpenApiDocumentForDump } from '../openapi-key-order';
import { cloneSpecValue, isSpecRecord, readSpecString } from '../spec-record';

const OAS3_MANAGED_ROOT_KEYS = new Set([
  'openapi',
  'swagger',
  'info',
  'servers',
  'paths',
  'components',
  'security',
  'tags',
]);

export interface CanonicalizeResult {
  identity: SpecIdentity;
  document: Record<string, unknown>;
  passthrough: Record<string, unknown>;
  serversOmitted: boolean;
}

function collectPassthrough(doc: Record<string, unknown>): Record<string, unknown> {
  const passthrough: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc)) {
    if (OAS3_MANAGED_ROOT_KEYS.has(key)) {
      continue;
    }
    if (key.startsWith('x-apiora-')) {
      continue;
    }
    passthrough[key] = cloneSpecValue(value);
  }
  return passthrough;
}

export function oas3ToCanonical(doc: Record<string, unknown>): CanonicalizeResult {
  const identity = detectSpecIdentity(doc);
  const document: Record<string, unknown> = {
    info: isSpecRecord(doc['info']) ? cloneSpecValue(doc['info']) : {},
    paths: isSpecRecord(doc['paths']) ? cloneSpecValue(doc['paths']) : {},
  };

  if (isSpecRecord(doc['components'])) {
    document['components'] = cloneSpecValue(doc['components']);
  } else {
    document['components'] = { schemas: {} };
  }

  const components = document['components'] as Record<string, unknown>;
  if (!isSpecRecord(components['schemas'])) {
    components['schemas'] = {};
  }

  const serversOmitted = !Object.prototype.hasOwnProperty.call(doc, 'servers');
  if (Array.isArray(doc['servers'])) {
    document['servers'] = cloneSpecValue(doc['servers']);
  }

  if (Array.isArray(doc['tags'])) {
    document['tags'] = cloneSpecValue(doc['tags']);
  }

  if (Array.isArray(doc['security'])) {
    document['security'] = cloneSpecValue(doc['security']);
  }

  return {
    identity:
      identity.family === 'swagger'
        ? identity
        : { family: 'openapi', version: identity.version || '3.0.3' },
    document,
    passthrough: collectPassthrough(doc),
    serversOmitted,
  };
}

export function oas3FromCanonical(
  document: Record<string, unknown>,
  identity: SpecIdentity,
  passthrough: Record<string, unknown> = {},
): Record<string, unknown> {
  const native: Record<string, unknown> = {
    openapi: identity.version,
    info: isSpecRecord(document['info']) ? document['info'] : {},
    paths: isSpecRecord(document['paths']) ? document['paths'] : {},
    components: isSpecRecord(document['components']) ? document['components'] : { schemas: {} },
  };

  if (Array.isArray(document['servers'])) {
    native['servers'] = document['servers'];
  }

  if (Array.isArray(document['tags']) && document['tags'].length > 0) {
    native['tags'] = document['tags'];
  }

  if (Array.isArray(document['security']) && document['security'].length > 0) {
    native['security'] = document['security'];
  }

  for (const [key, value] of Object.entries(passthrough)) {
    if (key === 'openapi' || key === 'swagger' || key in native) {
      continue;
    }
    native[key] = value;
  }

  return prepareOpenApiDocumentForDump(native);
}

export function parseOas3ServerUrl(entry: unknown): {
  url: string;
  description: string;
} | null {
  if (!isSpecRecord(entry)) {
    return null;
  }
  const url = readSpecString(entry['url']);
  if (!url) {
    return null;
  }
  return {
    url,
    description: readSpecString(entry['description']),
  };
}
