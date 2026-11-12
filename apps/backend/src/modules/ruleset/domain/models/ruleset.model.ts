import type { RulesetGitSync, RulesetSource } from '@apiora/contracts';

export interface RulesetGitFields {
  repoUrl: string | null;
  ref: string | null;
  entryPath: string | null;
  commitSha: string | null;
  syncedAt: Date | null;
}

export interface RulesetModel {
  id: string;
  name: string;
  slug: string;
  description: string;
  source: RulesetSource;
  isPlatformDefault: boolean;
  storageKey: string;
  activeVersionId?: string | null;
  git: RulesetGitSync | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RulesetDetailModel extends RulesetModel {
  content: string;
}

export const toRulesetGitSync = (
  fields: RulesetGitFields,
): RulesetGitSync | null => {
  if (!fields.repoUrl || !fields.ref || !fields.entryPath) {
    return null;
  }

  return {
    repoUrl: fields.repoUrl,
    ref: fields.ref,
    entryPath: fields.entryPath,
    commitSha: fields.commitSha,
    syncedAt: fields.syncedAt?.toISOString() ?? null,
  };
};
