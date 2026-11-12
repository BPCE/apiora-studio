import { detectSpecIdentity, specIdentityFromVersion } from '@apiora/oas-parser';

import type { SpecIdentity } from '@apiora/oas-parser';

import { oas3FromCanonical, oas3ToCanonical } from './adapters/oas3-adapter';
import { swagger2FromCanonical, swagger2ToCanonical } from './adapters/swagger2-adapter';
import { isSpecRecord } from './spec-record';

import type { CanonicalizeResult } from './adapters/oas3-adapter';

export type { SpecIdentity } from '@apiora/oas-parser';
export {
  DEFAULT_OPENAPI_IDENTITY,
  SWAGGER_2_IDENTITY,
  detectSpecIdentity,
  isSwagger2Identity,
  specIdentityFromVersion,
} from '@apiora/oas-parser';

export type { CanonicalizeResult } from './adapters/oas3-adapter';

export interface SpecAdapter {
  toCanonical(doc: Record<string, unknown>): CanonicalizeResult;
  fromCanonical(
    document: Record<string, unknown>,
    identity: SpecIdentity,
    passthrough?: Record<string, unknown>,
  ): Record<string, unknown>;
}

const oas3Adapter: SpecAdapter = {
  toCanonical: oas3ToCanonical,
  fromCanonical: oas3FromCanonical,
};

const swagger2Adapter: SpecAdapter = {
  toCanonical: swagger2ToCanonical,
  fromCanonical: swagger2FromCanonical,
};

export function getSpecAdapter(identity: SpecIdentity): SpecAdapter {
  return identity.family === 'swagger' ? swagger2Adapter : oas3Adapter;
}

export function canonicalizeSpecDocument(
  doc: Record<string, unknown> | null | undefined,
): CanonicalizeResult | null {
  if (!isSpecRecord(doc)) {
    return null;
  }

  const identity = detectSpecIdentity(doc);
  return getSpecAdapter(identity).toCanonical(doc);
}

export function serializeCanonicalDocument(
  document: Record<string, unknown>,
  identity: SpecIdentity,
  passthrough: Record<string, unknown> = {},
): Record<string, unknown> {
  return getSpecAdapter(identity).fromCanonical(document, identity, passthrough);
}

export function resolveSnapshotsIdentity(
  specVersion: string,
  specIdentity?: SpecIdentity,
): SpecIdentity {
  if (specIdentity) {
    return specIdentity;
  }
  return specIdentityFromVersion(specVersion);
}
