export const OPENAPI_IMPORT_PROGRESS_MESSAGES = [
  'Creating your API project…',
  'Uploading the OpenAPI document…',
  'Validating the contract structure…',
  'Saving the specification…',
  'Preparing the editor…',
] as const;

export const OPENAPI_IMPORT_LARGE_PROGRESS_MESSAGES = [
  'Large OpenAPI contract detected — this may take a little longer…',
  'Creating your API project…',
  'Uploading the specification…',
  'Writing the contract to storage…',
  'Almost done — preparing the editor…',
] as const;

export const PROJECT_LOAD_PROGRESS_MESSAGES = [
  'Loading your API project…',
  'Fetching the OpenAPI specification…',
  'Parsing the contract…',
  'Building the editor workspace…',
  'Almost ready…',
] as const;

export const PROJECT_LOAD_LARGE_PROGRESS_MESSAGES = [
  'Large OpenAPI contract detected — loading may take a little longer…',
  'Fetching the specification…',
  'Parsing a large contract…',
  'Building the editor workspace…',
  'Almost ready…',
] as const;
