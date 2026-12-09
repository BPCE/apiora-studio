/**
 * Read-only subset of configuration the domain may consume.
 *
 * Keep this narrow: only fields actually read by use cases / seed services.
 * Full env parsing and infra-only settings stay on ConfigurationService
 * (JWT secret, DB URL, CORS, default ruleset git URLs, etc.).
 */
export interface AppConfigPort {
  readonly linterEngineId?: string;
  readonly s3ProjectIds?: readonly string[];
  readonly lintRulesetVersionId?: string;
  readonly rulesetGitSource?: { repoUrl: string; ref: string };
  readonly storageBackend?: 'filesystem' | 's3';
  readonly storageRoot: string;
  readonly rulesetPath: string | undefined;
  readonly rulesetCacheDir: string;
  readonly adminEmail: string;
  readonly adminPasswordHash: string;
}
