import { SHADOW_ENGINE_ID_PATTERN } from '@apiora/lint-persistence';
import { z } from 'zod';

const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

const baseConfigSchema = z.object({
  APIORA_S3_ENDPOINT: z.string().url().default('http://localhost:8333'),
  APIORA_S3_BUCKET: z.string().min(1).default('apiora-dev'),
  APIORA_S3_REGION: z.string().min(1).default('us-east-1'),
  APIORA_S3_ACCESS_KEY_ID: z.string().min(1).default('test'),
  APIORA_S3_SECRET_ACCESS_KEY: z.string().min(1).default('test'),
  APIORA_S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('true'),
  APIORA_S3_PROJECT_IDS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().uuid())),
  APIORA_LINTER_SHADOW_PROJECT_IDS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().uuid())),
  APIORA_LINTER_ENGINE_ID: z
    .string()
    .regex(SHADOW_ENGINE_ID_PATTERN)
    .optional(),
  APIORA_LINTER_SHADOW_ENGINE_ID: z
    .string()
    .regex(SHADOW_ENGINE_ID_PATTERN)
    .optional(),
  APIORA_LINT_RULESET_VERSION_ID: z.string().uuid().optional(),
  PORT: z.coerce.number().default(3000),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),

  ADMIN_EMAIL: z.string().email('ADMIN_EMAIL must be a valid email'),
  ADMIN_PASSWORD_HASH: z
    .string()
    .regex(
      BCRYPT_HASH_REGEX,
      'ADMIN_PASSWORD_HASH must be a bcrypt hash (use pnpm admin:hash-password)',
    ),

  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  APIORA_STORAGE_ROOT: z.string().min(1).default('./.storage'),
  APIORA_STORAGE_BACKEND: z.enum(['filesystem', 's3']).default('filesystem'),

  /** Comma-separated browser origins allowed for CORS (e.g. http://localhost:4200). */
  CORS_ORIGINS: z.string().default('http://localhost:4200'),

  /** Optional self-contained Spectral YAML. Skips repo cache sync when set (tests/offline). */
  APIORA_RULESET_PATH: z.string().optional(),

  /** Git clone URL of the BPCE guidelines rulesets repository. Required unless APIORA_RULESET_PATH is set. */
  DEFAULT_RULESET_REPO_URL: z.string().url().optional(),

  /** Branch or tag for DEFAULT_RULESET_REPO_URL. */
  DEFAULT_RULESET_REF: z.string().default('main'),
});

type BaseConfig = z.infer<typeof baseConfigSchema>;

/** After parse: either a local override path, or a required repo URL. */
export type AppConfig = Omit<
  BaseConfig,
  'APIORA_RULESET_PATH' | 'DEFAULT_RULESET_REPO_URL'
> &
  (
    | {
        APIORA_RULESET_PATH: string;
        DEFAULT_RULESET_REPO_URL?: string;
      }
    | {
        APIORA_RULESET_PATH?: undefined;
        DEFAULT_RULESET_REPO_URL: string;
      }
  );

const configSchemaInternal = baseConfigSchema
  .superRefine((env, ctx) => {
    const rulesetOverride = env.APIORA_RULESET_PATH?.trim();
    const repoUrl = env.DEFAULT_RULESET_REPO_URL?.trim();

    if (!rulesetOverride && !repoUrl) {
      ctx.addIssue({
        code: 'custom',
        message:
          'DEFAULT_RULESET_REPO_URL is required unless APIORA_RULESET_PATH is set.',
        path: ['DEFAULT_RULESET_REPO_URL'],
      });
    }
  })
  .transform((env): AppConfig => {
    const rulesetOverride = env.APIORA_RULESET_PATH?.trim();
    const repoUrl = env.DEFAULT_RULESET_REPO_URL?.trim();

    if (rulesetOverride) {
      return {
        ...env,
        APIORA_RULESET_PATH: rulesetOverride,
        ...(repoUrl ? { DEFAULT_RULESET_REPO_URL: repoUrl } : {}),
      };
    }

    if (!repoUrl) {
      throw new Error(
        'DEFAULT_RULESET_REPO_URL is required unless APIORA_RULESET_PATH is set.',
      );
    }

    return {
      ...env,
      APIORA_RULESET_PATH: undefined,
      DEFAULT_RULESET_REPO_URL: repoUrl,
    };
  });

export const parseAppConfig = (env: Record<string, unknown>): AppConfig =>
  configSchemaInternal.parse(env);
