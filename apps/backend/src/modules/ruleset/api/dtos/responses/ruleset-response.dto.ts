import { RulesetSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class RulesetResponseDto extends createZodDto(RulesetSchema) {}
