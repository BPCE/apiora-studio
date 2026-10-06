import type { ModelingEndpointSchemasDoc } from './modeling-request-bodies';
import type { OpenApiHttpMethod } from './paths';

export const APIORA_ENDPOINTS_EXTENSION_KEY = 'x-apiora-endpoints';
export const APIORA_ENDPOINTS_VERSION = 1;

export type EndpointParamKind = 'headers' | 'path' | 'query';
export type EndpointParamType = 'string' | 'number' | 'integer' | 'boolean';
export type EndpointErrorStyle = 'rfc7807' | 'custom';
export type EndpointResponseType = 'success' | 'error';

export interface EndpointParamRow {
  name: string;
  type: EndpointParamType;
  required: boolean;
  description: string;
  modelingParameterId?: string;
}

export interface EndpointIoInputRow {
  contentType: string;
  modelRef: string;
}

export interface EndpointIoOutputRow {
  httpCode: string;
  responseType: EndpointResponseType;
  modelRef: string;
}

export interface EndpointErrorHttpRow {
  code: string;
  meaning: string;
  /** Per-status error model (`#/components/schemas/…`). Falls back to `errors.schemaRef` when empty. */
  schemaRef: string;
}

export interface EndpointErrorMappingRow {
  businessCode: string;
  http: string;
  message: string;
}

export interface EndpointErrorsForm {
  style: EndpointErrorStyle;
  schemaRef: string;
  contentType: string;
  http: EndpointErrorHttpRow[];
  mapping: EndpointErrorMappingRow[];
}

export interface ApiEndpointForm {
  id: string;
  method: OpenApiHttpMethod;
  path: string;
  deprecated: boolean;
  action: string;
  description: string;
  operationId: string;
  tag: string;
  params: Record<EndpointParamKind, EndpointParamRow[]>;
  io: {
    inputs: EndpointIoInputRow[];
    outputs: EndpointIoOutputRow[];
  };
  errors: EndpointErrorsForm;
}

export interface EndpointOpenApiBuildContext {
  requestBodySchemas?: ModelingEndpointSchemasDoc | null;
  responseSchemas?: ModelingEndpointSchemasDoc | null;
}

export interface OpenApiEndpointsDoc {
  apioraEndpointsVersion: number;
  endpoints: ApiEndpointForm[];
}
