import type { guidelinesTable } from '@infrastructure/database/schema';

export type GuidelineEntity = typeof guidelinesTable.$inferSelect;
export type CreateGuidelineEntity = typeof guidelinesTable.$inferInsert;
