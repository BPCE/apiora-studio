import { ProjectLintDomainMapper } from './project-lint-domain.mapper';

import type { ProjectLintStateEntity } from '@modules/project/spi/entities/project-lint.entity';

describe('[UNIT] ProjectLintDomainMapper', () => {
  it('filters generic info diagnostics from cached lint rows', () => {
    const entity = {
      projectId: 'project-1',
      lintedAt: new Date('2026-06-19T09:00:00.000Z'),
      hasErrors: false,
      rulesetId: null,
      diagnostics: [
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
      ],
    } as ProjectLintStateEntity;

    const model = ProjectLintDomainMapper.toModel(entity);

    expect(model.diagnostics.map((entry) => entry.code)).toEqual([
      'apiora-needs-whos-required',
      'schema-string-maxlength',
    ]);
    expect(model.summary).toEqual({ error: 0, warn: 1, info: 1, hint: 0 });
  });
});
