import { z } from 'zod';

// Canonical bcrypt hash: $2a$/$2b$/$2y$, 2-digit cost, then 53 chars of base64-like salt+hash.
const BCRYPT_HASH_REGEX = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

const rulesetEnvSchema = z
  .object({
    /** Optional self-contained Spectral YAML. Skips repo cache sync when set (tests/offline). */
    APIORA_RULESET_PATH: z.string().optional(),

    /** Git clone URL of the BPCE guidelines rulesets repository. Required unless APIORA_RULESET_PATH is set. */
    DEFAULT_RULESET_REPO_URL: z.string().url().optional(),

    /** Branch or tag for DEFAULT_RULESET_REPO_URL. */
    DEFAULT_RULESET_REF: z.string().default('main'),
  })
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
  });

export const configSchema = z
  .object({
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

    /** Comma-separated browser origins allowed for CORS (e.g. http://localhost:4200). */
    CORS_ORIGINS: z.string().default('http://localhost:4200'),
  })
  .and(rulesetEnvSchema);

export type AppConfig = z.infer<typeof configSchema>;
