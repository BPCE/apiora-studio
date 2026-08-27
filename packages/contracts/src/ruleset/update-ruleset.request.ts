import { z } from 'zod';

import {
  RULESET_CONTENT_MAX_CHARS,
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
} from './ruleset.schema';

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
    content: z
      .string()
      .min(1)
      .max(RULESET_CONTENT_MAX_CHARS)
      .optional()
      .meta({
        example: 'extends:\n  - spectral:oas\nrules: {}\n',
        description: 'When set, replaces the ruleset YAML on disk.',
      }),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.content !== undefined,
    { message: 'At least one of name, description, or content is required' },
  );

export type UpdateRulesetRequest = z.input<typeof UpdateRulesetRequestSchema>;
