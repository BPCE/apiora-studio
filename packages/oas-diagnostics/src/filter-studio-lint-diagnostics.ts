import type { OpenApiDiagnostic } from './types';

/** Spectral rule codes defined in Apiora custom rulesets (e.g. apiora-needs-ruleset.yaml). */
export const APIORA_CUSTOM_LINT_CODE_PREFIX = 'apiora-';

export const isApioraCustomLintCode = (code: string): boolean =>
  code.trim().toLowerCase().startsWith(APIORA_CUSTOM_LINT_CODE_PREFIX);

/**
 * Studio linter: keep errors and warnings, but only surface info/hint diagnostics
 * from Apiora journey rules (x-apiora-* custom rules), not generic OAS hints.
 */
export const filterStudioLintDiagnostics = (
  diagnostics: OpenApiDiagnostic[],
): OpenApiDiagnostic[] =>
  diagnostics.filter((diagnostic) => {
    if (diagnostic.severity !== 'info' && diagnostic.severity !== 'hint') {
      return true;
    }

    return isApioraCustomLintCode(diagnostic.code);
  });
