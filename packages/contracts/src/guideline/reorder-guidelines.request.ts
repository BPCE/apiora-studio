import * as z from 'zod';

import { uuidField } from '../common/openapi';

export const ReorderGuidelinesRequestSchema = z
  .object({
    ids: z
      .array(uuidField())
      .min(1)
      .meta({
        description:
          'Complete ordered list of every guideline id. Position becomes the array index.',
        example: [
          'f47ac10b-58cc-4372-a567-0e02b2c3d479',
          '550e8400-e29b-41d4-a716-446655440000',
        ],
      }),
  })
  .strict()
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const id of value.ids) {
      if (seen.has(id)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Guideline ids must be unique.',
          path: ['ids'],
        });
        return;
      }
      seen.add(id);
    }
  });

export type ReorderGuidelinesRequest = z.input<
  typeof ReorderGuidelinesRequestSchema
>;
