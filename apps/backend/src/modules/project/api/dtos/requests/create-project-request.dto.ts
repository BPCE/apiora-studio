import { CreateProjectRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CreateProjectRequestDto extends createZodDto(
  CreateProjectRequestSchema,
) {}
