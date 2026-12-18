import * as z from 'zod';

import { RulesetSchema } from './ruleset.schema';

export const ListRulesetsResponseSchema = z.object({
  items: z.array(RulesetSchema),
});

export type ListRulesetsResponse = z.infer<typeof ListRulesetsResponseSchema>;
