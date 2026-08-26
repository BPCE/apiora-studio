import { ImportProjectRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ImportProjectRequestDto extends createZodDto(
  ImportProjectRequestSchema,
) {}
