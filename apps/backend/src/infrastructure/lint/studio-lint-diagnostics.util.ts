import { filterStudioLintDiagnostics } from '@apiora/oas-diagnostics';

import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';

/** Studio API lint policy: applied when persisting and when serving cached results. */
export const applyStudioLintPolicy = (
  diagnostics: ProjectLintDiagnosticModel[],
): ProjectLintDiagnosticModel[] => filterStudioLintDiagnostics(diagnostics);
