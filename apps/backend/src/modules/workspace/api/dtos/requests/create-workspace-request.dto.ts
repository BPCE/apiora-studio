import { CreateWorkspaceRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CreateWorkspaceRequestDto extends createZodDto(
  CreateWorkspaceRequestSchema,
) {}
