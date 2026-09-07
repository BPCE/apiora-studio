export interface UpdateRulesetModel {
  name?: string;
  description?: string;
  repoUrl?: string;
  ref?: string;
  entryPath?: string | null;
  gitToken?: string;
}
