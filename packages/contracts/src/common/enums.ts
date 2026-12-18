import * as z from 'zod';

export const PROJECT_TYPES = ['rest', 'asyncapi', 'arazzo'] as const;
export const projectType = z.enum(PROJECT_TYPES);
export type ProjectType = z.infer<typeof projectType>;

export const SPEC_FAMILIES = ['openapi', 'asyncapi', 'arazzo'] as const;
export const specFamily = z.enum(SPEC_FAMILIES);
export type SpecFamily = z.infer<typeof specFamily>;

export const PROJECT_STEPS = [
  'info',
  'needs',
  'paths',
  'modeling',
  'security',
  'endpoints',
] as const;
export const projectStep = z.enum(PROJECT_STEPS);
export type ProjectStep = z.infer<typeof projectStep>;

export const SUPPORTED_CREATE_PROJECT_TYPES = ['rest'] as const;
export const supportedCreateProjectType = z.enum(SUPPORTED_CREATE_PROJECT_TYPES);
export type SupportedCreateProjectType = z.infer<
  typeof supportedCreateProjectType
>;

export const SUPPORTED_OPENAPI_VERSIONS = ['3.0.3', '3.1.0', '2.0'] as const;
export const supportedOpenApiVersion = z.enum(SUPPORTED_OPENAPI_VERSIONS);
export type SupportedOpenApiVersion = z.infer<typeof supportedOpenApiVersion>;

export const DEFAULT_PROJECT_DOCUMENT_VERSION = '1.0.0';
export const DEFAULT_PROJECT_SPEC_VERSION = '3.0.3';
export const DEFAULT_PROJECT_STEP: ProjectStep = 'info';
