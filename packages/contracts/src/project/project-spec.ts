import * as z from 'zod';

import { openApiContentSchema } from '../common/openapi-content-size';

const YAML_SPEC_EXAMPLE =
  'openapi: 3.0.3\ninfo:\n  title: Payments API\n  version: 1.0.0\npaths: {}\n';

export const PROJECT_SPEC_FORMATS = ['yaml', 'json'] as const;
export const projectSpecFormat = z.enum(PROJECT_SPEC_FORMATS);

export type ProjectSpecFormat = z.infer<typeof projectSpecFormat>;

export const ProjectSpecResponseSchema = z.object({
  specRevision: z.string().regex(/^\d+$/).optional(),
  etag: z.string().optional(),
  lintGeneration: z.string().regex(/^\d+$/).optional(),
  format: projectSpecFormat.meta({ example: 'yaml' }),
  content: z.string().meta({ example: YAML_SPEC_EXAMPLE }),
});

export type ProjectSpecResponse = z.infer<typeof ProjectSpecResponseSchema>;

export const PutProjectSpecRequestSchema = z
  .object({
    saveRequestId: z.string().uuid().optional(),
    content: openApiContentSchema.min(1).meta({
      example: YAML_SPEC_EXAMPLE,
      description: 'Full OpenAPI document as YAML text',
    }),
  })
  .strict();

export type PutProjectSpecRequest = z.infer<typeof PutProjectSpecRequestSchema>;
