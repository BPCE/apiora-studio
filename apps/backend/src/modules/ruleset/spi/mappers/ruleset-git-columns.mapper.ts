import type { PersistRulesetModel } from '@modules/ruleset/domain/models/persist-ruleset.model';

export const rulesetGitToColumns = (
  git: PersistRulesetModel['git'],
): {
  repoUrl: string | null;
  ref: string | null;
  entryPath: string | null;
  commitSha: string | null;
  syncedAt: Date | null;
} => {
  if (!git) {
    return {
      repoUrl: null,
      ref: null,
      entryPath: null,
      commitSha: null,
      syncedAt: null,
    };
  }

  return {
    repoUrl: git.repoUrl,
    ref: git.ref,
    entryPath: git.entryPath,
    commitSha: git.commitSha,
    syncedAt: git.syncedAt,
  };
};
