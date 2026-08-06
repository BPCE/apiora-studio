import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';

export interface SpectralRunnerPort {
  lintFile(specFilePath: string): Promise<ProjectLintDiagnosticModel[]>;
}
