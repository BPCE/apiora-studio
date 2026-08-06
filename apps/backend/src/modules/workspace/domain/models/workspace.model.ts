export type WorkspaceStatus = 'active' | 'archived';

export interface WorkspaceModel {
  id: string;
  name: string;
  slug: string;
  email: string;
  passwordHash: string;
  status: WorkspaceStatus;
  createdAt: Date;
  updatedAt: Date;
}
