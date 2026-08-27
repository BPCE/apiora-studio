import { ListRulesetsResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ListRulesetsResponseDto extends createZodDto(
  ListRulesetsResponseSchema,
) {}
