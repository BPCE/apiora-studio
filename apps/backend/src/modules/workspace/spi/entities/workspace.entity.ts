import type { workspacesTable } from '@infrastructure/database/schema';

export type WorkspaceEntity = typeof workspacesTable.$inferSelect;
export type CreateWorkspaceEntity = typeof workspacesTable.$inferInsert;
