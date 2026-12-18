import * as z from 'zod';

import { emailField } from '../common/openapi';
import { passwordField } from './workspace.schema';

export const CreateWorkspaceRequestSchema = z
  .object({
    name: z.string().min(1).meta({ example: 'Acme Corp' }),
    email: emailField('team@example.com'),
    password: passwordField(),
  })
  .strict();

export type CreateWorkspaceRequest = z.input<
  typeof CreateWorkspaceRequestSchema
>;
