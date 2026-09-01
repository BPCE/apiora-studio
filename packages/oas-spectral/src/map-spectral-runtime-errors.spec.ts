import { describe, expect, it } from 'vitest';

import { lintOpenApiContent } from './lint-openapi';
import {
  mapSpectralRuntimeErrors,
  SPECTRAL_RUNTIME_ERROR_CODE,
} from './map-spectral-runtime-errors';

describe('mapSpectralRuntimeErrors', () => {
  it('maps Nimma AggregateError sub-errors into lint diagnostics', () => {
    const aggregate = new AggregateError(
      [
        new Error(
          '$.paths[*][*] threw: ErrorWithCause("Function \\"validateOpIDNaming\\" threw an exception: Cannot read properties of undefined (reading \'split\')")',
        ),
        new Error(
          '$.paths[*][*] threw: ErrorWithCause("Function \\"validateOpIDNaming\\" threw an exception: Cannot read properties of undefined (reading \'split\')")',
        ),
      ],
      'Error running Nimma',
    );

    const diagnostics = mapSpectralRuntimeErrors(aggregate);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      severity: 'error',
      code: SPECTRAL_RUNTIME_ERROR_CODE,
      path: '#/paths',
      message:
        'At least one operation is missing operationId (ruleset rule "validateOpIDNaming").',
    });
  });
});

describe('lintOpenApiContent with third-party rulesets', () => {
  const doRulesetPath =
    '../../apps/backend/.storage/catalog/rulesets-global/1df7e80f-9a2f-4e5b-81fb-638300288d76/.spectral.yml';

  it('returns a runtime diagnostic instead of throwing when a custom rule crashes', async () => {
    const yaml = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /orders:
    get:
      summary: List orders
      responses:
        '200':
          description: Success
servers:
  - url: https://api.example.com/v1
`;

    const diagnostics = await lintOpenApiContent(yaml, {
      attachPositions: false,
      rulesetRef: { kind: 'file', path: doRulesetPath },
    });

    expect(diagnostics).toEqual([
      {
        severity: 'error',
        code: SPECTRAL_RUNTIME_ERROR_CODE,
        path: '#/paths/~1orders/get/operationId',
        message:
          'GET /orders is missing operationId. DigitalOcean ruleset expects snake_case like "orders_list".',
      },
    ]);
  });

  it('lists every operation missing operationId when the DO ruleset crashes', async () => {
    const yaml = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /orders:
    get:
      summary: List orders
      responses:
        '200':
          description: Success
  /rerere:
    post:
      summary: Update an existing pet
      responses:
        '200':
          description: Success
servers:
  - url: https://api.example.com/v1
`;

    const diagnostics = await lintOpenApiContent(yaml, {
      attachPositions: false,
      rulesetRef: { kind: 'file', path: doRulesetPath },
    });

    expect(diagnostics).toHaveLength(2);
    expect(diagnostics.map((diagnostic) => diagnostic.path)).toEqual([
      '#/paths/~1orders/get/operationId',
      '#/paths/~1rerere/post/operationId',
    ]);
  });
});
