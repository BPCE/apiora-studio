import { z } from 'zod';

import {
  RULESET_CONTENT_MAX_CHARS,
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
} from './ruleset.schema';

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
    content: z
      .string()
      .min(1)
      .max(RULESET_CONTENT_MAX_CHARS)
      .meta({
        example: 'extends:\n  - spectral:oas\nrules: {}\n',
        description: 'Spectral ruleset document as YAML text.',
      }),
  })
  .strict();

export type CreateRulesetRequest = z.input<typeof CreateRulesetRequestSchema>;
