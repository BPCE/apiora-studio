import { ListWorkspacesResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ListWorkspacesResponseDto extends createZodDto(
  ListWorkspacesResponseSchema,
) {}
