import type { ShadowAnalysis } from '@apiora/lint-persistence';

export type SpectralSeverity = 'error' | 'warn' | 'info' | 'hint';

export interface SpectralLintFileOptions {
  rulesetBundle?: { bytes: Uint8Array; hash: string };
  /** Absolute path to a Spectral ruleset YAML. When omitted, uses env/cache default. */
  rulesetFilePath?: string;
}

export interface SpectralLintContentOptions extends SpectralLintFileOptions {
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
  lintContentAnalysis(
    content: string,
    options: SpectralLintContentOptions,
  ): Promise<ShadowAnalysis>;

  lintFile(
    specFilePath: string,
    options?: SpectralLintFileOptions,
  ): Promise<SpectralDiagnosticModel[]>;

  lintContent(
    content: string,
    options?: SpectralLintContentOptions,
  ): Promise<SpectralDiagnosticModel[]>;
}
