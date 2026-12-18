import * as z from 'zod';

import { GUIDELINE_TITLE_MAX } from './guideline.schema';

export const CreateGuidelineRequestSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(GUIDELINE_TITLE_MAX)
      .meta({ example: 'Pagination' }),
    content: z
      .string()
      .trim()
      .min(1)
      .meta({
        example: 'Use cursor-based pagination and document `Link` headers.',
      }),
  })
  .strict();

export type CreateGuidelineRequest = z.input<
  typeof CreateGuidelineRequestSchema
>;
