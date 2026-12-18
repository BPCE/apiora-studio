import * as z from 'zod';

import { workspaceStatus } from './workspace.schema';

export const UpdateWorkspaceStatusRequestSchema = z
  .object({
    status: workspaceStatus.meta({ example: 'archived' }),
  })
  .strict();

export type UpdateWorkspaceStatusRequest = z.infer<
  typeof UpdateWorkspaceStatusRequestSchema
>;
