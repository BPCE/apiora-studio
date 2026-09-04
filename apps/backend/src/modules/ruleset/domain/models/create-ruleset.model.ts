export interface CreateRulesetModel {
  name: string;
  description: string;
  repoUrl: string;
  ref?: string;
  entryPath?: string;
  gitToken?: string;
}
