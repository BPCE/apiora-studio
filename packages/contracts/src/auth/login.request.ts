import * as z from 'zod';

import { emailField } from '../common/openapi';

export const LoginAuthRequestSchema = z
  .object({
    email: emailField('team@example.com'),
    password: z.string().min(1).meta({ example: 'ChangeMe123!' }),
  })
  .strict();

export type LoginAuthRequest = z.input<typeof LoginAuthRequestSchema>;
