export type {
  CheckProblem,
  DiagnosticSeverity,
  LintSummary,
  OpenApiDiagnostic,
} from './types';
export { DIAGNOSTIC_SEVERITIES } from './types';

export { spectralPathToJsonPointer } from './spectral-path-to-json-pointer';
export {
  mapSpectralDiagnostics,
  type SpectralDiagnosticLike,
} from './map-spectral-diagnostics';
export {
  APIORA_CUSTOM_LINT_CODE_PREFIX,
  filterOasCheckDiagnostics,
  filterStudioLintDiagnostics,
  isApioraCustomLintCode,
} from './filter-studio-lint-diagnostics';
export { buildLintSummary, hasLintErrors } from './summary';
export { yamlLineForPointer } from './yaml-line-for-pointer';
export {
  attachYamlPositions,
  checkProblemsToWorkbenchSeverity,
} from './attach-positions';
export {
  compareDiagnostics,
  compareLintAnalyses,
  type LintAnalysisEvidence,
} from './compare-lint-analyses';

export { createYamlPositionResolver, type YamlPositionResolver } from './yaml-position-resolver';
export { jsonPointerToSegments } from './json-pointer-to-segments';
