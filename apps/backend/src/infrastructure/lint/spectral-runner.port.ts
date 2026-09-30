import type { ProjectLintDiagnosticModel } from '@modules/project/domain/models/project-lint-diagnostic.model';

export interface SpectralLintFileOptions {
  /** Absolute path to a Spectral ruleset YAML. When omitted, uses env/cache default. */
  rulesetFilePath?: string;
}

export interface SpectralLintContentOptions {
  /** Absolute path to a Spectral ruleset YAML. When omitted, uses env/cache default. */
  rulesetFilePath?: string;
  /** When true (default), attach YAML line/column for editor navigation. */
  attachPositions?: boolean;
}

export interface SpectralDiagnosticModel extends ProjectLintDiagnosticModel {
  line?: number;
  column?: number;
}

export interface SpectralRunnerPort {
  lintFile(
    specFilePath: string,
    options?: SpectralLintFileOptions,
  ): Promise<ProjectLintDiagnosticModel[]>;

  lintContent(
    content: string,
    options?: SpectralLintContentOptions,
  ): Promise<SpectralDiagnosticModel[]>;
}
