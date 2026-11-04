import { z } from 'zod';

import {
  countOpenApiContentLines,
  OPENAPI_STUDIO_CONTENT_MAX_CHARS,
  OPENAPI_STUDIO_CONTENT_MAX_LINES,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from '../common/openapi-content-size';
import { uuidField } from '../common/openapi';

const IMPORT_CONTENT_EXAMPLE =
  'openapi: 3.0.3\ninfo:\n  title: Payments API\n  version: 1.0.0\npaths: {}\n';

/** Soft ceiling aligned with OAS Check / studio OpenAPI size guard. */
export const IMPORT_PROJECT_CONTENT_MAX_CHARS = OPENAPI_STUDIO_CONTENT_MAX_CHARS;
export const IMPORT_PROJECT_CONTENT_MAX_LINES = OPENAPI_STUDIO_CONTENT_MAX_LINES;
export const IMPORT_PROJECT_CONTENT_TOO_LARGE_MESSAGE =
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE;

export const ImportProjectRequestSchema = z
  .object({
    saveRequestId: z.string().uuid().optional(),
    content: z
      .string()
      .min(1)
      .max(IMPORT_PROJECT_CONTENT_MAX_CHARS, {
        message: IMPORT_PROJECT_CONTENT_TOO_LARGE_MESSAGE,
      })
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
  .strict()
  .superRefine((value, ctx) => {
    if (countOpenApiContentLines(value.content) > IMPORT_PROJECT_CONTENT_MAX_LINES) {
      ctx.addIssue({
        code: 'custom',
        path: ['content'],
        message: IMPORT_PROJECT_CONTENT_TOO_LARGE_MESSAGE,
      });
    }
  });

export type ImportProjectRequest = z.input<typeof ImportProjectRequestSchema>;
