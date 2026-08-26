import { UpdateGuidelineRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class UpdateGuidelineRequestDto extends createZodDto(
  UpdateGuidelineRequestSchema,
) {}
