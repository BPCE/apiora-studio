import { AdminAuthResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class AdminAuthResponseDto extends createZodDto(
  AdminAuthResponseSchema,
) {}
