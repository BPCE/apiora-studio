import { resolveLintNavigationTarget } from './project-lint-navigation.util';

describe('resolveLintNavigationTarget', () => {
  it('routes description issues to the info step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/info',
        code: 'info-description-provided',
        message: 'A description of the API (info.description) must be provided',
      }),
    ).toEqual({ step: 'info', fieldId: 'api-description' });
  });

  it('routes security scheme issues to the security step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#',
        code: 'security-rules-defined-oas3',
        message: 'Security schemes must be defined',
      }),
    ).toEqual({ step: 'security', fieldId: null });
  });

  it('routes base path issues to the info servers field', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/servers',
        code: 'basepath-defined',
        message: 'Base path must be defined in at least a server in servers',
      }),
    ).toEqual({ step: 'info', fieldId: 'api-servers-0-url' });
  });

  it('routes operation issues to the endpoints step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/paths/~1payments/get/operationId',
        code: 'operation-operationId',
        message: 'Operation must have "operationId".',
      }),
    ).toEqual({ step: 'endpoints', fieldId: null });
  });

  it('routes generic operationId runtime errors to the endpoints step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/paths',
        code: 'spectral-ruleset-runtime',
        message:
          'Ruleset rule "validateOpIDNaming" requires operationId on every operation.',
      }),
    ).toEqual({ step: 'endpoints', fieldId: null });
  });

  it('routes schema issues to the modeling step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/components/schemas/User/properties/email',
        code: 'model-integrity-bad-required-attribute',
        message: 'Required field is missing from properties.',
      }),
    ).toEqual({ step: 'modeling', fieldId: null });
  });

  it('routes owasp schema warnings to the modeling step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/components/schemas/Model1/properties/name',
        code: 'owasp:schema-string-format',
        message:
          'Schema of type string should specify a format, pattern, enum, or const.',
      }),
    ).toEqual({ step: 'modeling', fieldId: null });
  });

  it('does not route schema property description issues to the info step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/components/schemas/Model1/properties/description',
        code: 'owasp:schema-string-maxlength',
        message: 'Schema of type string must specify maxLength, enum, or const.',
      }),
    ).toEqual({ step: 'modeling', fieldId: null });
  });

  it('does not route schema properties named security to the security step', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/components/schemas/Model1/properties/security',
        code: 'property-name-casing',
        message: 'Property name must be in lowerCamelCase or be _links',
      }),
    ).toEqual({ step: 'modeling', fieldId: null });
  });

  it('routes needs diagnostics before generic info fallbacks', () => {
    expect(
      resolveLintNavigationTarget({
        path: '#/x-apiora-needs/whats',
        code: 'apiora-needs-what-required',
        message: 'At least one Use case must describe the need (Use case field filled in).',
      }),
    ).toEqual({ step: 'needs', fieldId: 'what-0' });
  });
});
