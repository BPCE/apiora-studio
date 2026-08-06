import { applyStudioLintPolicy } from './studio-lint-diagnostics.util';

describe('[UNIT] applyStudioLintPolicy', () => {
  it('drops generic info diagnostics but keeps Apiora custom info rules', () => {
    const diagnostics = applyStudioLintPolicy([
      {
        severity: 'info',
        code: 'schema-object-suspicious',
        path: '#/components/schemas/Model1',
        message:
          'An object schema definition without any required properties is suspicious.',
      },
      {
        severity: 'info',
        code: 'apiora-needs-whos-required',
        path: '#/x-apiora-needs/whos',
        message: 'Whos (who?) global must be provided in x-apiora-needs.',
      },
      {
        severity: 'warn',
        code: 'schema-string-maxlength',
        path: '#/components/schemas/Model1/properties/id',
        message: 'Schema of type string must specify maxLength.',
      },
    ]);

    expect(diagnostics.map((entry) => entry.code)).toEqual([
      'apiora-needs-whos-required',
      'schema-string-maxlength',
    ]);
  });
});
