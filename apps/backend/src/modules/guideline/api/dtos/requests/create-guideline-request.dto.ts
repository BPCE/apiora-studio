import { CreateGuidelineRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CreateGuidelineRequestDto extends createZodDto(
  CreateGuidelineRequestSchema,
) {}
