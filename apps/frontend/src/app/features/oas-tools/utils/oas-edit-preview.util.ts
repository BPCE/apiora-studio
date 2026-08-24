import type { OpenApiDocument } from '@apiora/studio-spec';
import { checkOpenApi } from '@apiora/oas-parser';

const EMPTY_PREVIEW: OpenApiDocument = {
  openapi: '3.0.3',
  info: {
    title: 'Empty spec',
    version: '1.0.0',
    description: 'Paste OpenAPI YAML on the left to see the preview.',
  },
  paths: {},
};

export type OasEditPreview = {
  spec: OpenApiDocument;
  parseError: string | null;
};

export function buildOasEditPreview(yaml: string): OasEditPreview {
  if (!yaml.trim()) {
    return { spec: EMPTY_PREVIEW, parseError: null };
  }

  const result = checkOpenApi(yaml, { level: 'syntax' });
  if (!result.ok || !result.document) {
    const message = result.problems[0]?.message ?? 'Invalid OpenAPI document.';
    return {
      spec: {
        openapi: '3.0.3',
        info: {
          title: 'Invalid OpenAPI document',
          version: '0.0.0',
          description: `Fix the YAML on the left.\n\n${message}`,
        },
        paths: {},
      },
      parseError: message,
    };
  }

  return {
    spec: result.document as OpenApiDocument,
    parseError: null,
  };
}
