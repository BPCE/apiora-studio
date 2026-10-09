import { z } from 'zod';

import { uuidField } from '../common/openapi';

/** Soft ceiling aligned with Express `HTTP_REQUEST_BODY_LIMIT` (15mb), same as project import. */
export const OAS_CHECK_CONTENT_MAX_CHARS = 12_000_000;

export const CheckOasRequestSchema = z
  .object({
    content: z
      .string()
      .max(OAS_CHECK_CONTENT_MAX_CHARS)
      .meta({
        description: 'OpenAPI document (YAML or JSON) to lint with Spectral.',
        example: 'openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n',
      }),
    rulesetId: uuidField()
      .nullable()
      .optional()
      .meta({
        description:
          'Catalogue ruleset id. Null/omitted uses the Business API platform default (same as the project journey linter).',
      }),
  })
  .strict();

export type CheckOasRequest = z.input<typeof CheckOasRequestSchema>;
