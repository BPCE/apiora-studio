import { createEmptyModelingField, createNewModelingModel } from '@apiora/studio-spec';

import { resolveModelingLintFocusTarget } from './project-modeling-lint-navigation.util';

describe('resolveModelingLintFocusTarget', () => {
  it('focuses the matching property on the target model', () => {
    const model = {
      ...createNewModelingModel('Model1'),
      fields: [
        {
          ...createEmptyModelingField(),
          id: 'field-name',
          name: 'name',
          type: 'string' as const,
        },
      ],
    };

    expect(
      resolveModelingLintFocusTarget(
        {
          path: '#/components/schemas/Model1/properties/name',
          code: 'owasp:schema-string-format',
          message:
            'Schema of type string should specify a format, pattern, enum, or const.',
        },
        [model],
      ),
    ).toEqual({
      modelId: model.id,
      fieldId: `modeling-field-${model.id}-field-name`,
      modelingFieldTreeId: '0',
    });
  });

  it('returns null when the schema name does not exist in the form', () => {
    const model = {
      ...createNewModelingModel('Model1'),
      fields: [createEmptyModelingField()],
    };

    expect(
      resolveModelingLintFocusTarget(
        {
          path: '#/components/schemas/OtherModel/properties/name',
          code: 'owasp:schema-string-format',
          message:
            'Schema of type string should specify a format, pattern, enum, or const.',
        },
        [model],
      ),
    ).toBeNull();
  });
});
