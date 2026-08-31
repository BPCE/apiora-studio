import { z } from 'zod';

import {
  RULESET_DESCRIPTION_MAX,
  RULESET_NAME_MAX,
} from './ruleset.schema';
import {
  RULESET_ENTRY_PATH_MAX,
  RULESET_REF_MAX,
  RULESET_REPO_URL_MAX,
  RulesetGitSourceSchema,
} from './ruleset-git-source.schema';

const sourceUrlField = z
  .string()
  .trim()
  .url()
  .max(RULESET_REPO_URL_MAX)
  .meta({
    example:
      'https://raw.githubusercontent.com/BPCE/bpce-api-guidelines-rulesets/main/rulesets/main-ruleset.yaml',
    description:
      'Optional convenience URL. Normalized server-side to repoUrl + ref + entryPath.',
  });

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
      .optional()
      .meta({
        example: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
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
    sourceUrl: sourceUrlField.optional(),
  })
  .strict()
  .refine(
    (value) => value.sourceUrl !== undefined || value.repoUrl !== undefined,
    {
      message: 'Provide repoUrl, or sourceUrl to derive the Git source.',
    },
  )
  .refine(
    (value) =>
      value.entryPath === undefined || value.repoUrl !== undefined,
    { message: 'repoUrl is required when entryPath is set' },
  );

export type CreateRulesetRequest = z.input<typeof CreateRulesetRequestSchema>;

export const ResolvedRulesetGitSourceSchema = RulesetGitSourceSchema;

export type ResolvedRulesetGitSource = z.infer<
  typeof ResolvedRulesetGitSourceSchema
>;
