import { z } from 'zod';

import { uuidField } from '../common/openapi';

const IMPORT_CONTENT_EXAMPLE =
  'openapi: 3.0.3\ninfo:\n  title: Payments API\n  version: 1.0.0\npaths: {}\n';

/** Soft ceiling aligned with Express `HTTP_REQUEST_BODY_LIMIT` (15mb). */
export const IMPORT_PROJECT_CONTENT_MAX_CHARS = 12_000_000;

export const ImportProjectRequestSchema = z
  .object({
    content: z
      .string()
      .min(1)
      .max(IMPORT_PROJECT_CONTENT_MAX_CHARS)
      .meta({
        example: IMPORT_CONTENT_EXAMPLE,
        description:
          'OpenAPI document as YAML or JSON text. JSON is normalized to YAML server-side.',
      }),
    title: z
      .string()
      .min(1)
      .optional()
      .meta({
        example: 'Payments API',
        description:
          'Optional project title. Defaults to OpenAPI info.title, then "Imported API".',
      }),
    projectId: uuidField()
      .optional()
      .meta({
        description:
          'When set, replace the existing project spec (same workspace). When omitted, create a new project.',
      }),
  })
  .strict();

export type ImportProjectRequest = z.input<typeof ImportProjectRequestSchema>;
