export interface SaveProjectSpecModel {
  workspaceId: string;
  projectId: string;
  content: string;
  expectedRevision?: bigint;
  saveRequestId?: string;
}
