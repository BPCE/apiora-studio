import * as z from 'zod';

import { dateTimeField, uuidField } from '../common/openapi';

export const GUIDELINE_TITLE_MAX = 200;

export const GuidelineSchema = z.object({
  id: uuidField(),
  title: z.string().meta({ example: 'Pagination' }),
  content: z.string().meta({
    example: 'Use cursor-based pagination and document `Link` headers.',
  }),
  position: z
    .number()
    .int()
    .nonnegative()
    .meta({ example: 0, description: 'Manual catalogue order (0 = first).' }),
  createdAt: dateTimeField(),
  updatedAt: dateTimeField(),
});

export type Guideline = z.infer<typeof GuidelineSchema>;
