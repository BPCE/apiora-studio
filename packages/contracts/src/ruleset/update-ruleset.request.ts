import * as z from 'zod';

import {
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
} from './ruleset.schema';
import {
  RULESET_ENTRY_PATH_MAX,
  RULESET_REF_MAX,
  RULESET_REPO_URL_MAX,
  RulesetGitTokenSchema,
} from './ruleset-git-source.schema';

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
    repoUrl: z
      .string()
      .trim()
      .url()
      .max(RULESET_REPO_URL_MAX)
      .optional()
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
      .nullable()
      .optional()
      .meta({
        example: 'rulesets/main-universal-ruleset.yaml',
        description: 'Set to null to restore entry-path auto-detection.',
      }),
    gitToken: RulesetGitTokenSchema.optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.repoUrl !== undefined ||
      value.entryPath !== undefined ||
      value.ref !== undefined ||
      value.gitToken !== undefined,
    {
      message:
        'At least one of name, description, or git source fields is required',
    },
  );

export type UpdateRulesetRequest = z.input<typeof UpdateRulesetRequestSchema>;

export const SyncRulesetRequestSchema = z
  .object({
    gitToken: RulesetGitTokenSchema.optional(),
  })
  .strict();

export type SyncRulesetRequest = z.input<typeof SyncRulesetRequestSchema>;
