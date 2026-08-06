import { LoginAuthRequestSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class LoginAuthRequestDto extends createZodDto(LoginAuthRequestSchema) {}
