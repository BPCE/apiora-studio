import { resolve } from 'node:path';

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfigPort } from '@shared/ports/app-config.port';

import { parseAppConfig } from './validate-env';

import type { AppConfig } from './validate-env';

@Injectable()
export class ConfigurationService
  extends ConfigService
  implements AppConfigPort
{
  private readonly env: AppConfig;

  constructor() {
    super();
    this.env = parseAppConfig(process.env);
  }

  get linterEngineId(): string {
    const id = this.env.APIORA_LINTER_ENGINE_ID;

    if (!id)
      throw new Error(
        'APIORA_LINTER_ENGINE_ID is required; legacy lint is disabled',
      );

    return id;
  }

  get shadowProjectIds(): readonly string[] {
    return this.env.APIORA_LINTER_SHADOW_PROJECT_IDS;
  }

  get shadowEngineId(): string | undefined {
    return this.env.APIORA_LINTER_SHADOW_ENGINE_ID;
  }

  get s3() {
    return {
      endpoint: this.env.APIORA_S3_ENDPOINT,
      bucket: this.env.APIORA_S3_BUCKET,
      region: this.env.APIORA_S3_REGION,
      forcePathStyle: this.env.APIORA_S3_FORCE_PATH_STYLE === 'true',
      credentials: {
        accessKeyId: this.env.APIORA_S3_ACCESS_KEY_ID,
        secretAccessKey: this.env.APIORA_S3_SECRET_ACCESS_KEY,
      },
    };
  }

  get rulesetGitSource(): { repoUrl: string; ref: string } | undefined {
    const source = this.rulesetSource;
    return source.kind === 'repo'
      ? { repoUrl: source.repoUrl, ref: source.ref }
      : undefined;
  }

  get s3ProjectIds(): readonly string[] {
    return this.env.APIORA_S3_PROJECT_IDS;
  }

  get lintRulesetVersionId(): string | undefined {
    return this.env.APIORA_LINT_RULESET_VERSION_ID;
  }

  get port(): number {
    return this.env.PORT;
  }

  get nodeEnv(): AppConfig['NODE_ENV'] {
    return this.env.NODE_ENV;
  }

  get isDev(): boolean {
    return this.nodeEnv === 'development';
  }

  get isProd(): boolean {
    return this.nodeEnv === 'production';
  }

  get isTest(): boolean {
    return this.nodeEnv === 'test';
  }

  get databaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  get jwtSecret(): string {
    return this.env.JWT_SECRET;
  }

  get jwtExpiresIn(): string {
    return this.env.JWT_EXPIRES_IN;
  }

  get adminEmail(): string {
    return this.env.ADMIN_EMAIL;
  }

  get adminPasswordHash(): string {
    return this.env.ADMIN_PASSWORD_HASH;
  }

  get storageBackend(): 'filesystem' | 's3' {
    return this.env.APIORA_STORAGE_BACKEND;
  }

  get storageRoot(): string {
    return this.env.APIORA_STORAGE_ROOT;
  }

  get rulesetPath(): string | undefined {
    return this.env.APIORA_RULESET_PATH;
  }

  /**
   * Repo URL for the platform ruleset cache.
   * Present when `rulesetPath` is unset (guaranteed by `parseAppConfig`).
   */
  get defaultRulesetRepoUrl(): string | undefined {
    return this.env.DEFAULT_RULESET_REPO_URL;
  }

  get defaultRulesetRef(): string {
    return this.env.DEFAULT_RULESET_REF;
  }

  /** Local YAML override, or Git repo used to seed/sync platform builtins. */
  get rulesetSource():
    | { kind: 'path'; path: string }
    | { kind: 'repo'; repoUrl: string; ref: string } {
    if (typeof this.env.APIORA_RULESET_PATH === 'string') {
      return { kind: 'path', path: this.env.APIORA_RULESET_PATH };
    }

    return {
      kind: 'repo',
      repoUrl: this.env.DEFAULT_RULESET_REPO_URL,
      ref: this.env.DEFAULT_RULESET_REF,
    };
  }

  get rulesetCacheDir(): string {
    return resolve(this.storageRoot, 'rulesets-cache');
  }

  get corsOrigins(): string[] {
    return this.env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  }
}
