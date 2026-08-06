import type { projectLintStateTable } from '@infrastructure/database/schema';

export type ProjectLintStateEntity = typeof projectLintStateTable.$inferSelect;
export type UpsertProjectLintStateEntity =
  typeof projectLintStateTable.$inferInsert;
