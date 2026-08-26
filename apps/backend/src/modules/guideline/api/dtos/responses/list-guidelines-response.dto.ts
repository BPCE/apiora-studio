import { ListGuidelinesResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ListGuidelinesResponseDto extends createZodDto(
  ListGuidelinesResponseSchema,
) {}
