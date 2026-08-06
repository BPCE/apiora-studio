import { z } from 'zod';

import { projectStep } from '../common/enums';

export const UpdateProjectRequestSchema = z
  .object({
    title: z
      .string()
      .min(1)
      .optional()
      .meta({ example: 'Customer Management API v2' }),
    currentStep: projectStep.optional().meta({
      example: 'paths',
      description: 'UX resume pointer in the project journey',
    }),
  })
  .strict();

export type UpdateProjectRequest = z.infer<typeof UpdateProjectRequestSchema>;
