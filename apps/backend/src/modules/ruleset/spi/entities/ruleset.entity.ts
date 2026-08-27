import type { rulesetsTable } from '@infrastructure/database/schema';

export type RulesetEntity = typeof rulesetsTable.$inferSelect;
