import type { ProjectLintDiagnosticResponse, ProjectStep } from '@apiora/contracts';

import { isEndpointsLintDiagnostic, isOperationIdLintDiagnostic } from './project-endpoints-lint-navigation.util';
import { resolveInfoFormFieldId } from './project-info-lint-navigation.util';
import { isModelingLintDiagnostic } from './project-modeling-lint-navigation.util';
import {
  isNeedsLintDiagnostic,
  resolveNeedsFormFieldId,
} from './project-needs-lint-navigation.util';
import { isPathsLintDiagnostic } from './project-paths-lint-navigation.util';
import { isSecurityLintDiagnostic } from './project-security-lint-navigation.util';
import { buildLintHaystack, includesToken } from '../core/project-lint-text.util';

export interface ProjectLintNavigationTarget {
  step: ProjectStep;
  fieldId: string | null;
}

export const resolveLintNavigationTarget = (
  diagnostic: Pick<ProjectLintDiagnosticResponse, 'path' | 'code' | 'message'>,
): ProjectLintNavigationTarget | null => {
  const haystack = buildLintHaystack(diagnostic);

  if (isModelingLintDiagnostic(diagnostic)) {
    return { step: 'modeling', fieldId: null };
  }

  if (isNeedsLintDiagnostic(diagnostic)) {
    return {
      step: 'needs',
      fieldId: resolveNeedsFormFieldId(diagnostic),
    };
  }

  if (isEndpointsLintDiagnostic(diagnostic)) {
    return { step: 'endpoints', fieldId: null };
  }

  if (isOperationIdLintDiagnostic(diagnostic)) {
    return { step: 'endpoints', fieldId: null };
  }

  // Prefer concrete info pointers (e.g. #/servers / base path) before paths heuristics.
  const infoFieldId = resolveInfoFormFieldId(diagnostic);
  if (infoFieldId) {
    return { step: 'info', fieldId: infoFieldId };
  }

  if (
    isPathsLintDiagnostic(diagnostic) ||
    includesToken(haystack, 'basepath') ||
    includesToken(haystack, 'base path')
  ) {
    return { step: 'paths', fieldId: null };
  }

  if (isSecurityLintDiagnostic(diagnostic)) {
    return { step: 'security', fieldId: null };
  }

  return null;
};
