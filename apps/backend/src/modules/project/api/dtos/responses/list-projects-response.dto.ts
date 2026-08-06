import { ListProjectsResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ListProjectsResponseDto extends createZodDto(
  ListProjectsResponseSchema,
) {}
