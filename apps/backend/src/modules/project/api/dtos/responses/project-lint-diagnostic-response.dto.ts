import { ProjectLintDiagnosticResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ProjectLintDiagnosticResponseDto extends createZodDto(
  ProjectLintDiagnosticResponseSchema,
) {}
