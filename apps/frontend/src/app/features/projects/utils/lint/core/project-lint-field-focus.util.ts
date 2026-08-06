import type { LinterSeverityFilter } from './project-lint-display.util';

export const LINT_FIELD_HIGHLIGHT_MS = 2000;
const LINT_FIELD_FOCUS_MAX_ATTEMPTS = 40;

const applyLintFieldFocus = (
  element: HTMLElement,
  fieldId: string,
  severity: LinterSeverityFilter,
  onHighlight: (highlight: { fieldId: string; severity: LinterSeverityFilter } | null) => void,
  getTimer: () => ReturnType<typeof setTimeout> | null,
  setTimer: (timer: ReturnType<typeof setTimeout> | null) => void,
): void => {
  element.focus();
  element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  onHighlight({ fieldId, severity });

  const existingTimer = getTimer();
  if (existingTimer) {
    clearTimeout(existingTimer);
  }

  setTimer(
    setTimeout(() => {
      onHighlight(null);
      setTimer(null);
    }, LINT_FIELD_HIGHLIGHT_MS),
  );
};

export const focusLintField = (
  fieldId: string,
  severity: LinterSeverityFilter,
  onHighlight: (highlight: { fieldId: string; severity: LinterSeverityFilter } | null) => void,
  getTimer: () => ReturnType<typeof setTimeout> | null,
  setTimer: (timer: ReturnType<typeof setTimeout> | null) => void,
  onSuccess?: () => void,
): void => {
  let attempts = 0;

  const tryFocus = (): void => {
    const element = document.getElementById(fieldId);
    if (element instanceof HTMLElement) {
      applyLintFieldFocus(element, fieldId, severity, onHighlight, getTimer, setTimer);
      onSuccess?.();
      return;
    }

    attempts += 1;
    if (attempts < LINT_FIELD_FOCUS_MAX_ATTEMPTS) {
      requestAnimationFrame(tryFocus);
    }
  };

  requestAnimationFrame(tryFocus);
};

/** Defer focus until the form tab and target field are in the DOM (cross-step navigation). */
export const scheduleLintFieldFocus = (focus: () => void): void => {
  queueMicrotask(() => {
    requestAnimationFrame(focus);
  });
};
