import { z } from 'zod';

export const RULESET_ENTRY_PATH_MAX = 500;
export const RULESET_REF_MAX = 200;
export const RULESET_REPO_URL_MAX = 2_000;

export const RulesetGitSourceSchema = z.object({
  repoUrl: z
    .string()
    .trim()
    .url()
    .max(RULESET_REPO_URL_MAX)
    .meta({
      example: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
    }),
  ref: z
    .string()
    .trim()
    .min(1)
    .max(RULESET_REF_MAX)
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
        'Optional. Auto-detected from common Spectral locations when omitted.',
    }),
});

export type RulesetGitSource = z.infer<typeof RulesetGitSourceSchema>;

/** Git provenance persisted on catalogue rows after a successful import/sync. */
export const RulesetGitSyncSchema = z.object({
  repoUrl: z
    .string()
    .trim()
    .url()
    .max(RULESET_REPO_URL_MAX)
    .meta({
      example: 'https://github.com/BPCE/bpce-api-guidelines-rulesets.git',
    }),
  ref: z
    .string()
    .trim()
    .min(1)
    .max(RULESET_REF_MAX)
    .meta({ example: 'main' }),
  entryPath: z
    .string()
    .trim()
    .min(1)
    .max(RULESET_ENTRY_PATH_MAX)
    .meta({ example: 'rulesets/main-universal-ruleset.yaml' }),
  commitSha: z
    .string()
    .nullable()
    .meta({ example: 'a1b2c3d4e5f6789012345678901234567890abcd' }),
  syncedAt: z
    .string()
    .datetime()
    .nullable()
    .meta({ example: '2026-08-31T12:00:00.000Z' }),
});

export type RulesetGitSync = z.infer<typeof RulesetGitSyncSchema>;
