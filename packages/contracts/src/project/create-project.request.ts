import * as z from 'zod';

import {
  DEFAULT_PROJECT_SPEC_VERSION,
  projectType,
  supportedOpenApiVersion,
} from '../common/enums';

export const CreateProjectRequestSchema = z
  .object({
    title: z.string().min(1).meta({ example: 'Customer Management API' }),
    projectType: projectType
      .optional()
      .default('rest')
      .meta({ example: 'rest' }),
    specVersion: supportedOpenApiVersion
      .optional()
      .default(DEFAULT_PROJECT_SPEC_VERSION)
      .meta({ example: DEFAULT_PROJECT_SPEC_VERSION }),
  })
  .strict();

export type CreateProjectRequest = z.input<typeof CreateProjectRequestSchema>;
