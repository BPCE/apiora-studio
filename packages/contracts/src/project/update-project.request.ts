import * as z from 'zod';

import { projectStep } from '../common/enums';
import { uuidField } from '../common/openapi';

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
    activeRulesetId: uuidField()
      .nullable()
      .optional()
      .meta({
        description:
          'Set to a catalogue ruleset id, or null to use the Business API platform default. Triggers async re-lint when changed.',
      }),
  })
  .strict()
  .refine(
    (value) =>
      value.title !== undefined ||
      value.currentStep !== undefined ||
      value.activeRulesetId !== undefined,
    {
      message:
        'At least one of title, currentStep, or activeRulesetId is required',
    },
  );

export type UpdateProjectRequest = z.infer<typeof UpdateProjectRequestSchema>;
