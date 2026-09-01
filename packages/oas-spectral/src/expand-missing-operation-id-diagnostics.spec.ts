import { describe, expect, it } from 'vitest';

import {
  collectMissingOperationIdDiagnostics,
  expandMissingOperationIdDiagnostics,
  suggestOperationId,
} from './expand-missing-operation-id-diagnostics';
import { SPECTRAL_RUNTIME_ERROR_CODE } from './map-spectral-runtime-errors';

describe('suggestOperationId', () => {
  it('suggests DigitalOcean-style operationId examples from path and method', () => {
    expect(suggestOperationId('GET', '/orders')).toBe('orders_list');
    expect(suggestOperationId('POST', '/rerere')).toBe('rerere_create');
    expect(suggestOperationId('DELETE', '/droplets/{id}')).toBe('droplets_delete');
  });
});

describe('collectMissingOperationIdDiagnostics', () => {
  it('lists each operation missing operationId', () => {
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

    expect(collectMissingOperationIdDiagnostics(yaml)).toEqual([
      {
        severity: 'error',
        code: SPECTRAL_RUNTIME_ERROR_CODE,
        path: '#/paths/~1orders/get/operationId',
        message:
          'GET /orders is missing operationId. DigitalOcean ruleset expects snake_case like "orders_list".',
      },
      {
        severity: 'error',
        code: SPECTRAL_RUNTIME_ERROR_CODE,
        path: '#/paths/~1rerere/post/operationId',
        message:
          'POST /rerere is missing operationId. DigitalOcean ruleset expects snake_case like "rerere_create".',
      },
    ]);
  });
});

describe('expandMissingOperationIdDiagnostics', () => {
  it('replaces generic validateOpIDNaming runtime errors with per-operation diagnostics', () => {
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

    const expanded = expandMissingOperationIdDiagnostics(yaml, [
      {
        severity: 'error',
        code: SPECTRAL_RUNTIME_ERROR_CODE,
        path: '#/paths',
        message:
          'Ruleset rule "validateOpIDNaming" requires operationId on every operation.',
      },
    ]);

    expect(expanded).toHaveLength(1);
    expect(expanded[0]?.path).toBe('#/paths/~1orders/get/operationId');
  });
});
