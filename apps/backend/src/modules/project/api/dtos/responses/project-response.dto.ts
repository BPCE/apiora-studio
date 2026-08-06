import { ProjectSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ProjectResponseDto extends createZodDto(ProjectSchema) {}
