import { ListInfoExtensionsResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ListInfoExtensionsResponseDto extends createZodDto(
  ListInfoExtensionsResponseSchema,
) {}
