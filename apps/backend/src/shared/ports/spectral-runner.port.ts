export type SpectralSeverity = 'error' | 'warn' | 'info' | 'hint';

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

export interface SpectralDiagnosticModel {
  severity: SpectralSeverity;
  code: string;
  path: string;
  message: string;
  line?: number;
  column?: number;
}

export interface SpectralRunnerPort {
  lintFile(
    specFilePath: string,
    options?: SpectralLintFileOptions,
  ): Promise<SpectralDiagnosticModel[]>;

  lintContent(
    content: string,
    options?: SpectralLintContentOptions,
  ): Promise<SpectralDiagnosticModel[]>;
}
