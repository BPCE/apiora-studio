import * as z from 'zod';

import { dateTimeField, uuidField } from '../common/openapi';
import { RulesetGitSyncSchema } from './ruleset-git-source.schema';

export const RULESET_NAME_MAX = 200;
export const RULESET_DESCRIPTION_MAX = 2_000;
/** Soft ceiling aligned with Express body limits / large Spectral rulesets. */
export const RULESET_CONTENT_MAX_CHARS = 2_000_000;

export const RULESET_SOURCES = ['builtin', 'uploaded'] as const;

export type RulesetSource = (typeof RULESET_SOURCES)[number];

export const RulesetSchema = z.object({
  id: uuidField(),
  activeVersionId: uuidField().nullable().optional(),
  name: z.string().meta({ example: 'Business API (default)' }),
  slug: z.string().meta({ example: 'bpce-business-api' }),
  description: z.string().meta({ example: 'BPCE Business API release.' }),
  source: z.enum(RULESET_SOURCES).meta({ example: 'builtin' }),
  isPlatformDefault: z.boolean().meta({ example: true }),
  git: RulesetGitSyncSchema.nullable().meta({
    description:
      'Git source and last sync metadata. Null for builtin or legacy file imports.',
  }),
  createdAt: dateTimeField(),
  updatedAt: dateTimeField(),
});

export type Ruleset = z.infer<typeof RulesetSchema>;

/** Admin detail includes YAML content loaded from storage. */
export const RulesetDetailSchema = RulesetSchema.extend({
  content: z.string().meta({
    example: 'extends:\n  - spectral:oas\nrules: {}\n',
  }),
});

export type RulesetDetail = z.infer<typeof RulesetDetailSchema>;

/** Public version metadata: object-storage credentials/locations remain server-side. */
export const RulesetVersionSchema = z.object({
  id: uuidField(),
  rulesetId: uuidField(),
  bundleHash: z.string().regex(/^[a-f0-9]{64}$/),
  commitSha: z.string().nullable(),
});

export type RulesetVersion = z.infer<typeof RulesetVersionSchema>;
