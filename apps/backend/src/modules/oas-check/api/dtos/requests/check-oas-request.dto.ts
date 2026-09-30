import { CheckOasRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CheckOasRequestDto extends createZodDto(CheckOasRequestSchema) {}
