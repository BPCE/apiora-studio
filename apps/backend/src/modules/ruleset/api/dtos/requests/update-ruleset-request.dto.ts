import { UpdateRulesetRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class UpdateRulesetRequestDto extends createZodDto(
  UpdateRulesetRequestSchema,
) {}
