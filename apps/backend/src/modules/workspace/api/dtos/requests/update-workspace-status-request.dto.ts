import { UpdateWorkspaceStatusRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class UpdateWorkspaceStatusRequestDto extends createZodDto(
  UpdateWorkspaceStatusRequestSchema,
) {}
