/**
 * Studio-wide ceiling for pasted / imported OpenAPI documents.
 * Larger contracts overwhelm Spectral and the HTTP path (502 / timeouts).
 */
export const OPENAPI_STUDIO_CONTENT_MAX_CHARS = 500_000;
export const OPENAPI_STUDIO_CONTENT_MAX_LINES = 20_000;

export const OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE =
  'This OpenAPI document is too large for Apiora (max 20,000 lines or 500,000 characters). Split or simplify the contract before continuing.';

export const countOpenApiContentLines = (content: string): number => {
  if (content.length === 0) {
    return 0;
  }
  let lines = 1;
  for (let index = 0; index < content.length; index += 1) {
    if (content.charCodeAt(index) === 10) {
      lines += 1;
    }
  }
  return lines;
};

export const isOpenApiStudioContentTooLarge = (content: string): boolean =>
  content.length > OPENAPI_STUDIO_CONTENT_MAX_CHARS ||
  countOpenApiContentLines(content) > OPENAPI_STUDIO_CONTENT_MAX_LINES;
