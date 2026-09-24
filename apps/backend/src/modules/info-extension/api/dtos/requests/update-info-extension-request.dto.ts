import { UpdateInfoExtensionRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class UpdateInfoExtensionRequestDto extends createZodDto(
  UpdateInfoExtensionRequestSchema,
) {}
