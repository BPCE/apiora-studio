import { ProjectSpecResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ProjectSpecResponseDto extends createZodDto(
  ProjectSpecResponseSchema,
) {}
