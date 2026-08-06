import type { PersistProjectLintModel } from '@modules/project/domain/models/persist-project-lint.model';
import type { UpsertProjectLintStateEntity } from '@modules/project/spi/entities/project-lint.entity';

export class PersistProjectLintEntityMapper {
  static toEntity(
    model: PersistProjectLintModel,
  ): UpsertProjectLintStateEntity {
    return {
      projectId: model.projectId,
      lintedAt: model.lintedAt,
      hasErrors: model.hasErrors,
      diagnostics: model.diagnostics,
      rulesetId: model.rulesetId,
    };
  }
}
