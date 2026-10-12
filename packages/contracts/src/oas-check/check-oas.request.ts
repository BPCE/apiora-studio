import { z } from 'zod';

import { uuidField } from '../common/openapi';

/**
 * OAS Check is a paste-and-validate tool. Larger contracts belong in the
 * project journey (disk + async linter). Keep well under the HTTP body limit.
 */
export const OAS_CHECK_CONTENT_MAX_CHARS = 500_000;
export const OAS_CHECK_CONTENT_MAX_LINES = 20_000;

export const OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE =
  'This OpenAPI document is too large for OAS Check (max 20,000 lines or 500,000 characters). Import it into a project to use the workspace linter.';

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

export const isOasCheckContentTooLarge = (content: string): boolean =>
  content.length > OAS_CHECK_CONTENT_MAX_CHARS ||
  countOpenApiContentLines(content) > OAS_CHECK_CONTENT_MAX_LINES;

export const CheckOasRequestSchema = z
  .object({
    content: z
      .string()
      .max(OAS_CHECK_CONTENT_MAX_CHARS, {
        message: OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE,
      })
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
  .strict()
  .superRefine((value, ctx) => {
    if (countOpenApiContentLines(value.content) > OAS_CHECK_CONTENT_MAX_LINES) {
      ctx.addIssue({
        code: 'custom',
        path: ['content'],
        message: OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE,
      });
    }
  });

export type CheckOasRequest = z.input<typeof CheckOasRequestSchema>;
