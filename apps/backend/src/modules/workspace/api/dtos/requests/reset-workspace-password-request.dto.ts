import { ResetWorkspacePasswordRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ResetWorkspacePasswordRequestDto extends createZodDto(
  ResetWorkspacePasswordRequestSchema,
) {}
