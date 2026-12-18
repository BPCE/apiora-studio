import * as z from 'zod';

import { GuidelineSchema } from './guideline.schema';

export const ListGuidelinesResponseSchema = z.object({
  items: z.array(GuidelineSchema),
});

export type ListGuidelinesResponse = z.infer<
  typeof ListGuidelinesResponseSchema
>;
