import * as z from 'zod';

import { positiveIntField } from './openapi';

import type { ZodType } from 'zod';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(DEFAULT_PAGE),
  limit: z.coerce.number().int().positive().max(MAX_LIMIT).default(DEFAULT_LIMIT),
});

export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const paginated = <T extends ZodType>(itemSchema: T) =>
  z.object({
    items: z.array(itemSchema),
    page: positiveIntField(DEFAULT_PAGE),
    limit: positiveIntField(DEFAULT_LIMIT),
    hasNext: z.boolean().meta({ example: false }),
  });
