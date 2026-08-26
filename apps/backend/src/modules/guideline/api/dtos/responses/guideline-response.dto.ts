import { GuidelineSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class GuidelineResponseDto extends createZodDto(GuidelineSchema) {}
