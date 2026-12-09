import type { ModelingExplorerFolderKey } from '../../components/modeling-explorer/modeling-explorer.component';

export const REQUEST_BODY_METHODS = new Set(['POST', 'PUT', 'PATCH']);

export const EXPLORER_SPLIT_STORAGE_KEY = 'Apiora-modeling-explorer-width-v1';
export const EXPLORER_SPLIT_CSS_VAR = '--modeling-explorer-width';

export const EXPLORER_IDLE_COPY = {
  title: 'Explorer',
  desc: 'Open a folder on the left to work on models, parameters, requests, responses, examples, or errors.',
};

export const EXPLORER_FOLDER_LABELS: Record<ModelingExplorerFolderKey, string> = {
  models: 'Models',
  requestBodies: 'Requests',
  responses: 'Responses',
  parameters: 'Parameters',
  examples: 'Examples',
  errors: 'Errors',
};

export const EXPLORER_SECTION_COPY: Record<string, { title: string; desc: string }> = {
  parameters: {
    title: 'Parameters',
    desc: 'Create or select a reusable parameter (name, primitive type, required).',
  },
  examples: {
    title: 'Examples',
    desc: 'Example payloads and sample requests will be managed here. This section is coming soon.',
  },
  requestBodies: {
    title: 'Requests',
    desc: 'Pick a POST, PUT, or PATCH endpoint to model its JSON request payload.',
  },
  responses: {
    title: 'Responses',
    desc: 'Pick an endpoint on the left to model its JSON response.',
  },
  errors: {
    title: 'Errors',
    desc: 'Reusable error payloads and problem details (RFC 7807 style) will be managed here. This section is coming soon.',
  },
};

export const DEFAULT_FOLDER_OPEN: Record<ModelingExplorerFolderKey, boolean> = {
  models: true,
  requestBodies: false,
  responses: false,
  parameters: false,
  examples: false,
  errors: false,
};

export const MODEL_TYPE_CLASS_MAP: Record<string, string> = {
  string: 'modeling-root--string',
  integer: 'modeling-root--integer',
  number: 'modeling-root--number',
  boolean: 'modeling-root--boolean',
  model: 'project-modeling__model-type--model',
  object: 'project-modeling__model-type--object',
  allOf: 'project-modeling__model-type--allof',
  oneOf: 'project-modeling__model-type--oneof',
  anyOf: 'project-modeling__model-type--anyof',
};

export const ENDPOINT_SCHEMA_TYPE_CLASS_MAP: Record<string, string> = {
  model: 'project-modeling__model-type--model',
  object: 'project-modeling__model-type--object',
  array: 'project-modeling__model-type--array',
  allOf: 'project-modeling__model-type--allof',
  oneOf: 'project-modeling__model-type--oneof',
  anyOf: 'project-modeling__model-type--anyof',
};
