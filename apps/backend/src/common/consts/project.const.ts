export const PROJECT_TYPES = ['rest', 'asyncapi', 'arazzo'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const SPEC_FAMILIES = ['openapi', 'asyncapi', 'arazzo'] as const;
export type SpecFamily = (typeof SPEC_FAMILIES)[number];

export const SUPPORTED_CREATE_PROJECT_TYPES = ['rest'] as const;
export type SupportedCreateProjectType =
  (typeof SUPPORTED_CREATE_PROJECT_TYPES)[number];

export const SUPPORTED_OPENAPI_VERSIONS = ['3.0.3', '3.1.0', '2.0'] as const;
export type SupportedOpenApiVersion =
  (typeof SUPPORTED_OPENAPI_VERSIONS)[number];

/** Exact creatable versions, plus any 3.0.x / 3.1.x line for import. */
export function isSupportedOpenApiVersion(version: string): boolean {
  const trimmed = version.trim();
  if ((SUPPORTED_OPENAPI_VERSIONS as readonly string[]).includes(trimmed)) {
    return true;
  }
  return /^(3\.0|3\.1)(\.\d+)?$/.test(trimmed);
}

export const PROJECT_STEPS = [
  'info',
  'needs',
  'paths',
  'modeling',
  'security',
  'endpoints',
] as const;
export type ProjectStep = (typeof PROJECT_STEPS)[number];

export const DEFAULT_PROJECT_DOCUMENT_VERSION = '1.0.0';
export const DEFAULT_PROJECT_SPEC_VERSION = '3.0.3';
export const DEFAULT_PROJECT_STEP: ProjectStep = 'info';
