import { preferDiagnosticLintFieldId } from './project-lint-text.util';

describe('preferDiagnosticLintFieldId', () => {
  const diagnostic = {
    path: '#/components/schemas/Model1/properties/name',
    code: 'owasp:schema-string-format',
    message: 'Schema issue',
    severity: 'warn' as const,
  };

  it('prefers the diagnostic resolver over a stale preferred field id', () => {
    expect(
      preferDiagnosticLintFieldId(diagnostic, 'security-scheme-0-name', () => 'modeling-field-1'),
    ).toBe('modeling-field-1');
  });

  it('falls back to the preferred field id when the resolver returns null', () => {
    expect(
      preferDiagnosticLintFieldId(diagnostic, 'api-description', () => null),
    ).toBe('api-description');
  });
});
