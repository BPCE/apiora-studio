import { AuthResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class AuthResponseDto extends createZodDto(AuthResponseSchema) {}
