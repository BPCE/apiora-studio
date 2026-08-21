import { describe, expect, it } from 'vitest';

import { checkOpenApiWithRuleset } from './index';

const OPERATION_SPEC = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /clients:
    get:
      responses:
        '200':
          description: ok
`;

describe('checkOpenApiWithRuleset', () => {
  it('rejects an empty document', () => {
    const result = checkOpenApiWithRuleset('   ');
    expect(result.ok).toBe(false);
    expect(result.parseOk).toBe(false);
    expect(result.problems[0]?.code).toBe('empty-spec');
  });

  it('reports YAML parse errors without style rules', () => {
    const result = checkOpenApiWithRuleset('openapi: [unclosed', 'bpce-strict');
    expect(result.parseOk).toBe(false);
    expect(result.problems[0]?.code).toBe('yaml-parse');
    expect(result.problems.some((problem) => problem.code === 'operation-operationId')).toBe(
      false,
    );
  });

  it('flags missing operationId as error on BPCE strict', () => {
    const result = checkOpenApiWithRuleset(OPERATION_SPEC, 'bpce-strict');
    expect(result.parseOk).toBe(true);
    expect(result.ok).toBe(false);
    expect(result.problems.some((problem) => problem.code === 'operation-operationId')).toBe(
      true,
    );
    expect(result.problems.some((problem) => problem.code === 'operation-tags')).toBe(true);
    expect(result.problems.some((problem) => problem.code === 'operation-4xx-response')).toBe(
      true,
    );
    expect(result.summary.error).toBeGreaterThan(0);
  });

  it('downgrades operationId to warn on OAS recommended', () => {
    const result = checkOpenApiWithRuleset(OPERATION_SPEC, 'oas-recommended');
    const operationId = result.problems.find((problem) => problem.code === 'operation-operationId');
    expect(operationId?.severity).toBe('warn');
    expect(result.problems.some((problem) => problem.code === 'operation-tags')).toBe(false);
    expect(result.ok).toBe(true);
  });

  it('skips style rules on the lightweight ruleset', () => {
    const result = checkOpenApiWithRuleset(OPERATION_SPEC, 'lightweight');
    expect(result.parseOk).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.problems.some((problem) => problem.code.startsWith('operation-'))).toBe(false);
  });
});
