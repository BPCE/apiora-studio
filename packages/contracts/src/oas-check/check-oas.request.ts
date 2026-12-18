import * as z from "zod";

import {
  countOpenApiContentLines,
  isOpenApiStudioContentTooLarge,
  OPENAPI_STUDIO_CONTENT_MAX_CHARS,
  OPENAPI_STUDIO_CONTENT_MAX_LINES,
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
} from "../common/openapi-content-size";
import { uuidField } from "../common/openapi";

export const OAS_CHECK_CONTENT_MAX_CHARS = OPENAPI_STUDIO_CONTENT_MAX_CHARS;
export const OAS_CHECK_CONTENT_MAX_LINES = OPENAPI_STUDIO_CONTENT_MAX_LINES;
export const OAS_CHECK_CONTENT_TOO_LARGE_MESSAGE =
  OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE;

export { countOpenApiContentLines, isOpenApiStudioContentTooLarge };

export const isOasCheckContentTooLarge = isOpenApiStudioContentTooLarge;

export const CheckOasRequestSchema = z
  .object({
    requestId: uuidField().optional(),
    content: z
      .string()
      .max(OPENAPI_STUDIO_CONTENT_MAX_CHARS, {
        message: OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
      })
      .meta({
        description: "OpenAPI document (YAML or JSON) to lint with Spectral.",
        example:
          "openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n",
      }),
    rulesetId: uuidField().nullable().optional().meta({
      description:
        "Catalogue ruleset id. Null/omitted uses the Business API platform default (same as the project journey linter).",
    }),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      countOpenApiContentLines(value.content) > OPENAPI_STUDIO_CONTENT_MAX_LINES
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: OPENAPI_STUDIO_CONTENT_TOO_LARGE_MESSAGE,
      });
    }
  });

export type CheckOasRequest = z.input<typeof CheckOasRequestSchema>;
