import { describe, expect, it } from 'vitest';

import { checkOpenApi, validateProjectSpecYaml } from './index';

describe('checkOpenApi', () => {
  it('accepts a minimal valid document at syntax level', () => {
    const result = checkOpenApi('openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n', {
      level: 'syntax',
    });

    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it('accepts a minimal Swagger 2 document', () => {
    const result = checkOpenApi(
      'swagger: "2.0"\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n',
    );

    expect(result.ok).toBe(true);
    expect(result.problems).toEqual([]);
  });

  it('reports structural problems', () => {
    const result = checkOpenApi('openapi: 3.0.3\npaths: {}\n');

    expect(result.ok).toBe(false);
    expect(result.problems.some((problem) => problem.code === 'oas-info-required')).toBe(
      true,
    );
  });

  it('reports yaml parse errors with line numbers when possible', () => {
    const result = checkOpenApi('openapi: 3.0.3\ninfo:\n  title: [unclosed');

    expect(result.ok).toBe(false);
    expect(result.problems[0]?.code).toBe('yaml-parse');
  });
});

describe('validateProjectSpecYaml', () => {
  it('rejects empty content', () => {
    expect(validateProjectSpecYaml('   ')).toEqual({
      valid: false,
      message: 'Spec content must not be empty',
    });
  });
});
