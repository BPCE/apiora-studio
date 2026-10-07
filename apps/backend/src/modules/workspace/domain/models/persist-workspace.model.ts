import type { WorkspaceStatus } from './workspace.model';

export interface PersistWorkspaceModel {
  name: string;
  slug: string;
  email: string;
  passwordHash: string;
  status: WorkspaceStatus;
}
