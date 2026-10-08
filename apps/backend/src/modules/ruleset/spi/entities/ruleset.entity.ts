import type { rulesetsTable } from '@infrastructure/database/schema';

export type RulesetEntity = typeof rulesetsTable.$inferSelect;
export type CreateRulesetEntity = typeof rulesetsTable.$inferInsert;
export type UpdateRulesetEntity = Partial<typeof rulesetsTable.$inferInsert>;
