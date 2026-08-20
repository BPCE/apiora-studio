export type SpecDialectFamily = 'openapi' | 'swagger';

export interface SpecIdentity {
  family: SpecDialectFamily;
  version: string;
}

export const DEFAULT_OPENAPI_IDENTITY: SpecIdentity = {
  family: 'openapi',
  version: '3.0.3',
};

export const SWAGGER_2_IDENTITY: SpecIdentity = {
  family: 'swagger',
  version: '2.0',
};

function readVersionToken(value: unknown): string {
  if (typeof value === 'string' && value.trim()) {
    return value.trim();
  }

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value === 2) {
      return '2.0';
    }
    return String(value);
  }

  return '';
}

/**
 * Read `swagger` / `openapi` from a parsed mapping.
 * Missing both keys defaults to OpenAPI 3.0.3 (new empty studio docs).
 * A present `swagger` field is never rewritten to OpenAPI 3.
 */
export function detectSpecIdentity(
  source: Record<string, unknown> | null | undefined,
): SpecIdentity {
  if (!source) {
    return { ...DEFAULT_OPENAPI_IDENTITY };
  }

  const swagger = readVersionToken(source['swagger']);
  if (swagger) {
    return {
      family: 'swagger',
      version: swagger === '2' ? '2.0' : swagger,
    };
  }

  const openapi = readVersionToken(source['openapi']);
  if (openapi) {
    return {
      family: 'openapi',
      version: openapi,
    };
  }

  return { ...DEFAULT_OPENAPI_IDENTITY };
}

export function specIdentityFromVersion(version: string): SpecIdentity {
  const trimmed = version.trim();
  if (!trimmed) {
    return { ...DEFAULT_OPENAPI_IDENTITY };
  }

  if (trimmed === '2' || trimmed === '2.0' || trimmed.startsWith('2.')) {
    return {
      family: 'swagger',
      version: trimmed === '2' ? '2.0' : trimmed,
    };
  }

  return {
    family: 'openapi',
    version: trimmed,
  };
}

export function isSwagger2Identity(identity: SpecIdentity): boolean {
  return identity.family === 'swagger';
}
