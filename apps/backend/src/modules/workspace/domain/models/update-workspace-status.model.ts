import type { WorkspaceStatus } from '../models/workspace.model';

export interface UpdateWorkspaceStatusModel {
  workspaceId: string;
  status: WorkspaceStatus;
}
