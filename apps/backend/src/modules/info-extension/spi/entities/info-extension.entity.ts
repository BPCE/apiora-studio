import type { infoExtensionsTable } from '@infrastructure/database/schema';

export type InfoExtensionEntity = typeof infoExtensionsTable.$inferSelect;
export type CreateInfoExtensionEntity = typeof infoExtensionsTable.$inferInsert;
