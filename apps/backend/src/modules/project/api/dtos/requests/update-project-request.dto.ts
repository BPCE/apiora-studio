import { UpdateProjectRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class UpdateProjectRequestDto extends createZodDto(
  UpdateProjectRequestSchema,
) {}
