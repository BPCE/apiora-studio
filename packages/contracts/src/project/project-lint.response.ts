import * as z from "zod";

import { countField, dateTimeField, uuidField } from "../common/openapi";

export const LINT_SEVERITIES = ["error", "warn", "info", "hint"] as const;
export const lintSeverity = z.enum(LINT_SEVERITIES);

export type LintSeverity = z.infer<typeof lintSeverity>;

export const ProjectLintSummaryResponseSchema = z.object({
  error: countField(1),
  warn: countField(2),
  info: countField(0),
  hint: countField(0),
});

export type ProjectLintSummaryResponse = z.infer<
  typeof ProjectLintSummaryResponseSchema
>;

export const ProjectLintDiagnosticResponseSchema = z.object({
  severity: lintSeverity.meta({ example: "error" }),
  code: z.string().meta({ example: "operation-operationId" }),
  path: z.string().meta({ example: "#/paths/~1payments/get" }),
  message: z.string().meta({ example: 'Operation must have "operationId".' }),
  line: z.number().int().nonnegative().optional(),
  column: z.number().int().nonnegative().optional(),
});

export type ProjectLintDiagnosticResponse = z.infer<
  typeof ProjectLintDiagnosticResponseSchema
>;

export const ProjectLintResponseSchema = z.object({
  status: z
    .enum([
      "idle",
      "queued",
      "running",
      "succeeded",
      "degraded",
      "failed",
      "superseded",
    ])
    .optional(),
  quality: z.enum(["complete", "degraded", "failed"]).nullable().optional(),
  lintedAt: dateTimeField().nullable().meta({
    description: "Epoch when never linted yet (lintedAt = 1970-01-01)",
  }),
  stale: z.boolean().optional().meta({
    description:
      "Published diagnostics do not match the effective revision, generation or ruleset version",
  }),
  hasErrors: z.boolean().meta({ example: true }),
  summary: ProjectLintSummaryResponseSchema,
  publicationId: uuidField().nullable(),
  specRevision: z.string().regex(/^\d+$/).optional(),
  requestedJobId: uuidField().nullable(),
  requestedGeneration: z.string().regex(/^\d+$/),
  total: countField(0),
  rulesetId: uuidField().nullable(),
});

export type ProjectLintResponse = z.infer<typeof ProjectLintResponseSchema>;

export const ProjectLintDiagnosticsQuerySchema = z.object({
  publicationId: z.uuid(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  severity: z.enum(["error", "warn", "info"]).optional(),
  cursor: z.string().max(2048).optional(),
});

export const ProjectLintDiagnosticsResponseSchema = z.object({
  publicationId: z.uuid(),
  items: z.array(
    ProjectLintDiagnosticResponseSchema.extend({
      ordinal: z.number().int().positive(),
    }),
  ),
  nextCursor: z.string().nullable(),
});

export type ProjectLintDiagnosticsQuery = z.infer<
  typeof ProjectLintDiagnosticsQuerySchema
>;
export type ProjectLintDiagnosticsResponse = z.infer<
  typeof ProjectLintDiagnosticsResponseSchema
>;
export type ProjectLintDiagnosticItem =
  ProjectLintDiagnosticsResponse["items"][number];
