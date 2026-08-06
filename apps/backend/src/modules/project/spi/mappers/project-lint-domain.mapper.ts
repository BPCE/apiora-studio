import { buildLintSummary, hasLintErrors } from '@apiora/oas-diagnostics';

import { applyStudioLintPolicy } from '@infrastructure/lint/studio-lint-diagnostics.util';

import type { ProjectLintModel } from '@modules/project/domain/models/project-lint.model';
import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';
import type { ProjectLintStateEntity } from '@modules/project/spi/entities/project-lint.entity';

export class ProjectLintDomainMapper {
  static toModel(entity: ProjectLintStateEntity): ProjectLintModel {
    const diagnostics = applyStudioLintPolicy(
      entity.diagnostics as ProjectLintDiagnosticModel[],
    );

    return {
      projectId: entity.projectId,
      lintedAt: entity.lintedAt,
      hasErrors: hasLintErrors(diagnostics),
      summary: buildLintSummary(diagnostics),
      diagnostics,
      rulesetId: entity.rulesetId,
    };
  }
}
