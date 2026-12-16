import { ProjectLintDiagnosticsQuerySchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ProjectLintDiagnosticsQueryDto extends createZodDto(
  ProjectLintDiagnosticsQuerySchema,
) {}
