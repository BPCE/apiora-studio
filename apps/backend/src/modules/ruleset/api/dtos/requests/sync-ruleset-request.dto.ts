import { SyncRulesetRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class SyncRulesetRequestDto extends createZodDto(
  SyncRulesetRequestSchema,
) {}
