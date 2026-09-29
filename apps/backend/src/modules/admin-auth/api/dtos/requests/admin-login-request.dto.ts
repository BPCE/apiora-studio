import { AdminLoginRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class AdminLoginRequestDto extends createZodDto(
  AdminLoginRequestSchema,
) {}
