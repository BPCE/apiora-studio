import * as z from 'zod';

import { dateTimeField, emailField, uuidField } from '../common/openapi';

export const WORKSPACE_STATUSES = ['active', 'archived'] as const;
export const workspaceStatus = z.enum(WORKSPACE_STATUSES);
export type WorkspaceStatus = z.infer<typeof workspaceStatus>;

export const WORKSPACE_PASSWORD_MIN_LENGTH = 8;

/**
 * Workspace password field shared by create/reset requests, with the project
 * convention error message.
 */
export const passwordField = (example = 'ChangeMe123!') =>
  z
    .string()
    .min(
      WORKSPACE_PASSWORD_MIN_LENGTH,
      'Password must be at least 8 characters long',
    )
    .meta({ example });

export const WorkspaceSchema = z
  .object({
    id: uuidField(),
    name: z.string().meta({ example: 'Acme Corp' }),
    slug: z.string().meta({ example: 'acme-corp' }),
    email: emailField('team@example.com'),
    status: workspaceStatus.meta({ example: 'active' }),
    createdAt: dateTimeField(),
    updatedAt: dateTimeField(),
  });

export type Workspace = z.infer<typeof WorkspaceSchema>;
