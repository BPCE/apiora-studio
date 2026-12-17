import { signal } from '@angular/core';
import type { ActivatedRoute } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';

import type { ProjectLintNavigationService } from '../../../services/project-lint-navigation.service';
import { ProjectStepLintFocusBridge } from './project-step-lint-focus.bridge';

describe('ProjectStepLintFocusBridge', () => {
  it('delegates diagnostic activation to the navigation service', () => {
    const swaggerAsideTab = signal<'swagger' | 'guidelines' | 'linter'>('swagger');
    const activate = vi.fn();
    const focusLint = vi.fn();
    const diagnostic = {
      path: '#/components/schemas/Model1/properties/name',
      code: 'owasp:schema-string-format',
      message: 'Schema issue',
      severity: 'warn' as const,
    };

    const bridge = new ProjectStepLintFocusBridge({
      getProjectId: () => 'project-1',
      step: 'modeling',
      route: {} as ActivatedRoute,
      lintNavigation: { activate } as unknown as ProjectLintNavigationService,
      swaggerAsideTab,
      focusLint,
    });

    bridge.onDiagnosticActivate({ diagnostic, publishedSource: undefined });

    expect(swaggerAsideTab()).toBe('linter');
    expect(activate).toHaveBeenCalledWith(
      'project-1',
      'modeling',
      diagnostic,
      expect.any(Function),
    );

    const sameStepFocus = activate.mock.calls[0]?.[3] as (
      fieldId: string,
      severity: string,
    ) => void;
    sameStepFocus('', 'warn');
    expect(focusLint).toHaveBeenCalledWith(diagnostic, 'warn', '', undefined);
  });
});
