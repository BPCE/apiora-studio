import { z } from 'zod';

import { countField, uuidField } from '../common/openapi';

export const OasCheckProblemSchema = z.object({
  severity: z.enum(['error', 'warn', 'info']).meta({ example: 'error' }),
  code: z.string().meta({ example: 'operation-operationId' }),
  message: z.string().meta({ example: 'Operation must have "operationId".' }),
  path: z.string().optional().meta({ example: '#/paths/~1orders/get' }),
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
    description: 'True when there are no error-severity diagnostics.',
    example: false,
  }),
  summary: OasCheckSummarySchema,
  problems: z.array(OasCheckProblemSchema),
  rulesetId: uuidField().nullable(),
});

export type CheckOasResponse = z.infer<typeof CheckOasResponseSchema>;
