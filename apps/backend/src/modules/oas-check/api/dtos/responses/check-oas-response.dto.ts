import { CheckOasResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CheckOasResponseDto extends createZodDto(CheckOasResponseSchema) {}
