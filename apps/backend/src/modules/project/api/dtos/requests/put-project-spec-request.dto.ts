import { PutProjectSpecRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class PutProjectSpecRequestDto extends createZodDto(
  PutProjectSpecRequestSchema,
) {}
