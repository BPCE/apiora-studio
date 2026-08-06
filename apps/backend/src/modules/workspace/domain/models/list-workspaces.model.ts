import type { WorkspaceModel } from './workspace.model';

export interface ListWorkspacesModel {
  items: WorkspaceModel[];
  hasNext: boolean;
}
