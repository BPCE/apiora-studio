import { CheckOasTicketSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class CheckOasResponseDto extends createZodDto(CheckOasTicketSchema) {}
