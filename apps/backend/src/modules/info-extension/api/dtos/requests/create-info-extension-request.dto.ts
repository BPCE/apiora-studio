import { CreateInfoExtensionRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CreateInfoExtensionRequestDto extends createZodDto(
  CreateInfoExtensionRequestSchema,
) {}
