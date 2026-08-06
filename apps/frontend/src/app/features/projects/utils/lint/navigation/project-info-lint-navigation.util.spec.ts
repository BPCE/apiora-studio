import { resolveInfoFormFieldId } from './project-info-lint-navigation.util';

describe('project-info-lint-navigation.util', () => {
  it('maps description issues on #/info', () => {
    expect(
      resolveInfoFormFieldId({
        path: '#/info',
        code: 'info-description',
        message: "Info 'description' must be present and non-empty string.",
      }),
    ).toBe('api-description');
  });

  it('maps contact issues on #/info', () => {
    expect(
      resolveInfoFormFieldId({
        path: '#/info',
        code: 'info-contact',
        message: "Info object must have 'contact' object.",
      }),
    ).toBe('api-contact-name');
  });

  it('maps explicit JSON pointers', () => {
    expect(
      resolveInfoFormFieldId({
        path: '#/info/title',
        code: 'x',
        message: 'x',
      }),
    ).toBe('api-title');

    expect(
      resolveInfoFormFieldId({
        path: '#/servers/1/url',
        code: 'x',
        message: 'x',
      }),
    ).toBe('api-servers-1-url');
  });

  it('ignores schema property pointers that look like info fields', () => {
    expect(
      resolveInfoFormFieldId({
        path: '#/components/schemas/Model1/properties/description',
        code: 'owasp:schema-string-maxlength',
        message: 'Schema of type string must specify maxLength, enum, or const.',
      }),
    ).toBeNull();
  });
});
