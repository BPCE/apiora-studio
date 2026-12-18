import * as z from 'zod';

import { emailField } from '../common/openapi';

export const AdminLoginRequestSchema = z
  .object({
    email: emailField('admin@apiora.local'),
    password: z.string().min(1).meta({ example: 'ChangeMe123!' }),
  })
  .strict();

export type AdminLoginRequest = z.input<typeof AdminLoginRequestSchema>;
