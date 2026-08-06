import { resolveSecurityFormFieldId } from './project-security-lint-navigation.util';

describe('resolveSecurityFormFieldId', () => {
  const schemes = [{ name: 'Scheme1' }, { name: 'BearerAuth' }];

  it('maps OAS3 scheme type pointers to the type field', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#/components/securitySchemes/Scheme1/type',
          code: 'security-oauth-public',
          message: 'Only oauth security definitions are allowed on public APIs',
        },
        schemes,
      ),
    ).toBe('security-scheme-0-type');
  });

  it('maps scheme key pointers without property to the name field', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#/components/securitySchemes/BearerAuth',
          code: 'security-defined',
          message: 'Security scheme is defined',
        },
        schemes,
      ),
    ).toBe('security-scheme-1-name');
  });

  it('maps apiKey parameter name pointers to api-key-name', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#/components/securitySchemes/Scheme1/name',
          code: 'api-key-name',
          message: 'Api key name is required',
        },
        schemes,
      ),
    ).toBe('security-scheme-0-api-key-name');
  });

  it('falls back to the first scheme row when schemes exist', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#',
          code: 'security-rules-defined-oas3',
          message: 'Security schemes must be defined',
        },
        schemes,
      ),
    ).toBe('security-scheme-0-name');
  });

  it('returns null for schema diagnostics', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#/components/schemas/Model1/properties/name',
          code: 'owasp:schema-string-format',
          message:
            'Schema of type string should specify a format, pattern, enum, or const.',
        },
        schemes,
      ),
    ).toBeNull();
  });

  it('returns null for schema properties named security', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#/components/schemas/Model1/properties/security',
          code: 'property-name-casing',
          message: 'Property name must be in lowerCamelCase or be _links',
        },
        schemes,
      ),
    ).toBeNull();
  });

  it('returns null when the referenced scheme was removed from the form', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#/components/securitySchemes/Scheme1/type',
          code: 'security-oauth-public',
          message: 'Only oauth security definitions are allowed on public APIs',
        },
        [],
      ),
    ).toBeNull();
  });

  it('returns null for generic security diagnostics when no schemes exist', () => {
    expect(
      resolveSecurityFormFieldId(
        {
          path: '#',
          code: 'security-rules-defined-oas3',
          message: 'Security schemes must be defined',
        },
        [],
      ),
    ).toBeNull();
  });
});
