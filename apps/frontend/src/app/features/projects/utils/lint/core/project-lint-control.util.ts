import type { LinterSeverityFilter } from './project-lint-display.util';

export const buildLintControlClass = (
  fieldId: string,
  highlight: { fieldId: string; severity: LinterSeverityFilter } | null,
  blockClassPrefix: string,
): string => {
  if (!highlight || highlight.fieldId !== fieldId) {
    return '';
  }

  return `${blockClassPrefix}__control--lint-${highlight.severity}`;
};
