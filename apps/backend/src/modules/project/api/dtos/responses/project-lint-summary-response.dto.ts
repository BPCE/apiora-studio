import { ProjectLintSummaryResponseSchema } from '@apiora/contracts';
import { createZodDto } from 'nestjs-zod';

export class ProjectLintSummaryResponseDto extends createZodDto(
  ProjectLintSummaryResponseSchema,
) {}
