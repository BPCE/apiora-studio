import { z } from 'zod';

import { RULESET_DESCRIPTION_MAX, RULESET_NAME_MAX } from './ruleset.schema';

export const UpdateRulesetRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(RULESET_NAME_MAX)
      .optional()
      .meta({ example: 'Retail API rules' }),
    description: z
      .string()
      .trim()
      .max(RULESET_DESCRIPTION_MAX)
      .optional()
      .meta({ example: 'Updated Spectral rules for retail contracts.' }),
    sourceUrl: z
      .string()
      .trim()
      .url()
      .max(2_000)
      .optional()
      .meta({
        example:
          'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/main/rulesets/main-ruleset.yaml',
        description:
          'When set, re-imports YAML from this public raw URL or private Git clone URL.',
      }),
    ref: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .meta({ example: 'main' }),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.sourceUrl !== undefined,
    {
      message: 'At least one of name, description, or sourceUrl is required',
    },
  )
  .refine((value) => value.sourceUrl !== undefined || value.ref === undefined, {
    message: 'ref requires sourceUrl',
  });

export type UpdateRulesetRequest = z.input<typeof UpdateRulesetRequestSchema>;
