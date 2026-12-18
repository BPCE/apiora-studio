import * as z from 'zod';

import { projectStep, projectType, specFamily } from '../common/enums';
import { dateTimeField, uuidField } from '../common/openapi';

export const ProjectSchema = z
  .object({
    id: uuidField(),
    workspaceId: uuidField(),
    title: z.string().meta({ example: 'Customer Management API' }),
    slug: z.string().meta({ example: 'customer-management-api' }),
    description: z.string().meta({ example: '' }),
    projectType: projectType.meta({ example: 'rest' }),
    specFamily: specFamily.meta({ example: 'openapi' }),
    specVersion: z.string().meta({ example: '3.0.3' }),
    documentVersion: z.string().meta({ example: '1.0.0' }),
    currentStep: projectStep.meta({
      example: 'info',
      description: 'UX resume pointer in the project journey',
    }),
    activeRulesetId: uuidField()
      .nullable()
      .meta({
        description:
          'Selected Spectral ruleset from the admin catalogue. Null uses the Business API platform default at lint time.',
      }),
    createdAt: dateTimeField(),
    updatedAt: dateTimeField(),
  });

export type Project = z.infer<typeof ProjectSchema>;
