import { z } from "zod";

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
  diagnostics: z.array(ProjectLintDiagnosticResponseSchema),
  rulesetId: uuidField().nullable(),
});

export type ProjectLintResponse = z.infer<typeof ProjectLintResponseSchema>;
