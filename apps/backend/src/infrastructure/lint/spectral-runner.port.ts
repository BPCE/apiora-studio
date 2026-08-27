import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';

export interface SpectralLintFileOptions {
  /** Absolute path to a Spectral ruleset YAML. When omitted, uses env/cache default. */
  rulesetFilePath?: string;
}

export interface SpectralRunnerPort {
  lintFile(
    specFilePath: string,
    options?: SpectralLintFileOptions,
  ): Promise<ProjectLintDiagnosticModel[]>;
}
