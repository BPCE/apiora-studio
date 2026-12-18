import * as z from 'zod';

import {
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
} from './ruleset.schema';
import {
  RULESET_ENTRY_PATH_MAX,
  RULESET_REF_MAX,
  RULESET_REPO_URL_MAX,
  RulesetGitSourceSchema,
  RulesetGitTokenSchema,
} from './ruleset-git-source.schema';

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
    repoUrl: z
      .string()
      .trim()
      .url()
      .max(RULESET_REPO_URL_MAX)
      .meta({
        example: 'https://github.com/org/api-rulesets.git',
      }),
    ref: z
      .string()
      .trim()
      .min(1)
      .max(RULESET_REF_MAX)
      .optional()
      .meta({ example: 'main' }),
    entryPath: z
      .string()
      .trim()
      .min(1)
      .max(RULESET_ENTRY_PATH_MAX)
      .optional()
      .meta({
        example: 'rulesets/main-universal-ruleset.yaml',
        description:
          'Optional path to the Spectral entry file. Auto-detected when omitted.',
      }),
    gitToken: RulesetGitTokenSchema.optional(),
  })
  .strict();

export type CreateRulesetRequest = z.input<typeof CreateRulesetRequestSchema>;

export const ResolvedRulesetGitSourceSchema = RulesetGitSourceSchema;

export type ResolvedRulesetGitSource = z.infer<
  typeof ResolvedRulesetGitSourceSchema
>;
