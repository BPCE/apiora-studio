import type { YamlParseProblem } from '@apiora/studio-spec';

export type YamlWorkbenchSeverity = 'error' | 'warning' | 'info';

export interface YamlWorkbenchProblem extends YamlParseProblem {
  row?: number;
  source?: string;
  code?: string;
}

export interface YamlWorkbenchElements {
  container?: HTMLElement;
  host: HTMLElement;
  aceMount: HTMLElement;
  splitter: HTMLElement;
  consolePanel: HTMLElement;
  consoleOutput: HTMLElement;
  consoleCount: HTMLElement;
}

export interface YamlWorkbenchOptions {
  elements: YamlWorkbenchElements;
  aceBase?: string;
  consoleStorageKey?: string;
  initialConsoleHeight?: number;
  minConsoleHeight?: number;
  maxConsoleHeight?: number;
  fontSizeStorageKey?: string;
  initialFontSize?: number;
  minFontSize?: number;
  maxFontSize?: number;
  readOnly?: boolean;
  initialLanguage?: 'yaml' | 'json';
  detectLanguage?: boolean;
  onChange?: (text: string, context: { language: string }) => void;
}
