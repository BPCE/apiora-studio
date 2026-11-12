import type { ProjectLintResponseDto } from '@modules/project/api/dtos/responses/project-lint-response.dto';
import type { ProjectLintModel } from '@modules/project/domain/models/project-lint.model';

const NEVER_LINTED_EPOCH_MS = 0;

export class ProjectLintResponseMapper {
  static toResponse(lint: ProjectLintModel): ProjectLintResponseDto {
    const neverLinted = lint.lintedAt.getTime() === NEVER_LINTED_EPOCH_MS;

    return {
      ...(lint.status ? { status: lint.status } : {}),
      ...(lint.quality !== undefined ? { quality: lint.quality } : {}),
      lintedAt: neverLinted ? null : lint.lintedAt.toISOString(),
      hasErrors: lint.hasErrors,
      summary: lint.summary,
      diagnostics: lint.diagnostics,
      rulesetId: lint.rulesetId,
      ...(lint.stale !== undefined ? { stale: lint.stale } : {}),
    };
  }
}
