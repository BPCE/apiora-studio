import * as z from 'zod';

import { passwordField } from './workspace.schema';

export const ResetWorkspacePasswordRequestSchema = z
  .object({
    password: passwordField(),
  })
  .strict();

export type ResetWorkspacePasswordRequest = z.input<
  typeof ResetWorkspacePasswordRequestSchema
>;
