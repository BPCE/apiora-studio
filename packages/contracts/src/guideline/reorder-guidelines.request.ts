import { z } from 'zod';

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
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222',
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
