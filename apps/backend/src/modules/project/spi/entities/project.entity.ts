import type { projectsTable } from '@infrastructure/database/schema';

export type ProjectEntity = typeof projectsTable.$inferSelect;
export type CreateProjectEntity = typeof projectsTable.$inferInsert;
