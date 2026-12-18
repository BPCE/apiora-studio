import * as z from 'zod';

import { positiveIntField } from './openapi';

export const ErrorResponseSchema = z.object({
  statusCode: positiveIntField(400),
  code: z.string().optional(),
  message: z.string().meta({ example: 'Validation failed' }),
});

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
