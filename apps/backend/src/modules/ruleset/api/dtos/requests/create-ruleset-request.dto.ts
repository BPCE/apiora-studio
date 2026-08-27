import { CreateRulesetRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CreateRulesetRequestDto extends createZodDto(
  CreateRulesetRequestSchema,
) {}
