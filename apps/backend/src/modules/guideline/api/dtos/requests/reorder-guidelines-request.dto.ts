import { ReorderGuidelinesRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ReorderGuidelinesRequestDto extends createZodDto(
  ReorderGuidelinesRequestSchema,
) {}
