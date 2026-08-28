import { z } from 'zod';

import { RULESET_DESCRIPTION_MAX, RULESET_NAME_MAX } from './ruleset.schema';

export const CreateRulesetRequestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(RULESET_NAME_MAX)
      .meta({ example: 'Retail API rules' }),
    description: z
      .string()
      .trim()
      .max(RULESET_DESCRIPTION_MAX)
      .optional()
      .meta({ example: 'Spectral rules for retail OpenAPI contracts.' }),
    sourceUrl: z
      .string()
      .trim()
      .url()
      .max(2_000)
      .meta({
        example:
          'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/main/rulesets/main-ruleset.yaml',
        description:
          'Public raw YAML URL, or private Bitbucket / internal Git clone URL (.git).',
      }),
    ref: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .meta({
        example: 'main',
        description: 'Branch or tag when sourceUrl is a Git clone URL (default: main).',
      }),
  })
  .strict();

export type CreateRulesetRequest = z.input<typeof CreateRulesetRequestSchema>;
