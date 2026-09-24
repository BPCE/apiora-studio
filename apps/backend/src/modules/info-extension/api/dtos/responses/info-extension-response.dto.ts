import { InfoExtensionSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class InfoExtensionResponseDto extends createZodDto(
  InfoExtensionSchema,
) {}
