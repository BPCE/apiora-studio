import { WorkspaceSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CreateWorkspaceResponseDto extends createZodDto(WorkspaceSchema) {}
