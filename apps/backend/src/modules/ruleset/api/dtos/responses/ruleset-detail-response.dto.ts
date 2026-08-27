import { RulesetDetailSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class RulesetDetailResponseDto extends createZodDto(
  RulesetDetailSchema,
) {}
