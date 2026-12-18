import * as z from "zod";

import { countField, uuidField } from "../common/openapi";

/** Max problems returned in an OAS Check HTTP response (summary stays complete). */
export const OAS_CHECK_PROBLEMS_RETURN_MAX = 2_000;

export const OasCheckProblemSchema = z.object({
  severity: z.enum(["error", "warn", "info"]).meta({ example: "error" }),
  code: z.string().meta({ example: "operation-operationId" }),
  message: z.string().meta({ example: 'Operation must have "operationId".' }),
  path: z.string().optional().meta({ example: "#/paths/~1orders/get" }),
  line: z.number().int().positive().optional().meta({ example: 12 }),
  column: z.number().int().positive().optional().meta({ example: 3 }),
});

export type OasCheckProblem = z.infer<typeof OasCheckProblemSchema>;

export const OasCheckSummarySchema = z.object({
  error: countField(1),
  warn: countField(2),
  info: countField(0),
});

export type OasCheckSummary = z.infer<typeof OasCheckSummarySchema>;

export const CheckOasResponseSchema = z.object({
  ok: z.boolean().meta({
    description: "True when there are no error-severity diagnostics.",
    example: false,
  }),
  summary: OasCheckSummarySchema,
  problems: z.array(OasCheckProblemSchema),
  problemsTruncated: z.boolean().meta({
    description:
      "True when `problems` is a sample of the full result; `summary` still reflects every issue.",
    example: false,
  }),
  rulesetId: uuidField().nullable(),
});

export type CheckOasResponse = z.infer<typeof CheckOasResponseSchema>;

/** POST returns 202; GET returns progress and a completed result without holding HTTP open. */
export const CheckOasTicketSchema = z.object({
  jobId: uuidField(),
  status: z.enum([
    "queued",
    "running",
    "succeeded",
    "degraded",
    "failed",
    "superseded",
  ]),
  quality: z.enum(["complete", "degraded", "failed"]).nullable(),
  expiresAt: z.string().datetime(),
  result: CheckOasResponseSchema.nullable(),
});

export type CheckOasTicket = z.infer<typeof CheckOasTicketSchema>;
