import * as z from 'zod';

import { paginated } from '../common/pagination';
import { ProjectSchema } from './project.schema';

export const ListProjectsResponseSchema = paginated(ProjectSchema);

export type ListProjectsResponse = z.infer<typeof ListProjectsResponseSchema>;
