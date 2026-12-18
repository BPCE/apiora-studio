import * as z from 'zod';

import { paginated } from '../common/pagination';
import { WorkspaceSchema } from './workspace.schema';

export const ListWorkspacesResponseSchema = paginated(WorkspaceSchema);

export type ListWorkspacesResponse = z.infer<
  typeof ListWorkspacesResponseSchema
>;
