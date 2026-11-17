import { ProjectLintDiagnosticsResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ProjectLintDiagnosticsResponseDto extends createZodDto(
  ProjectLintDiagnosticsResponseSchema,
) {}
