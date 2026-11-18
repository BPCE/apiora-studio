import { describe, expect, it, vi } from 'vitest';
import { Parser } from 'yaml';

import {
  checkOpenApi,
  validateProjectSpecYaml,
  parseProjectSpecYaml,
  parseOpenApiInfoFields,
} from './index';

describe('checkOpenApi', () => {
  it('accepts a minimal valid document at syntax level', () => {
    const result = checkOpenApi(
      'openapi: 3.0.3\ninfo:\n  title: Demo\n  version: 1.0.0\npaths: {}\n',
      {
        level: 'syntax',
      },
    );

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
    expect(
      result.problems.some((problem) => problem.code === 'oas-info-required'),
    ).toBe(true);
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

describe('single-pass project admission parity', () => {
  const fixtures = [
    '',
    '   ',
    '# comment',
    'null',
    '[]',
    '42',
    'openapi: 3.0.3\ninfo: {title: Demo, version: 1.0.0}\npaths: {}',
    'openapi: invalid\ninfo: {title: 12}\npaths: []',
    '{}',
    'info: null',
    'info: {description: details}',
    'info: {title: [unclosed}',
    'info: {title: A, title: B}',
    '---\ninfo: {}\n---\npaths: {}',
    'info: *missing',
    'defaults: &info {title: Anchored, version: 1.0.0}\ninfo: *info',
    'self: &self {child: *self}\ninfo: {title: Recursive}',
    '%YAML 1.1\n---\ninfo: {title: Demo, version: 1.0, description: yes}',
    'set: !!set {a: null, b: null}\ninfo: {title: Tagged}',
    'external: {$ref: "missing.yaml#/Item"}\ninfo: {title: Reference}',
  ];

  fixtures.push(
    `a: &a [x, x, x, x, x, x, x, x, x, x]\nb: &b [${Array(10).fill('*a').join(', ')}]\nc: [${Array(20).fill('*b').join(', ')}]`,
  );

  const previousValidation = (content: string) => {
    if (!content.trim())
      return { valid: false, message: 'Spec content must not be empty' };
    const result = checkOpenApi(content, { level: 'syntax' });
    return result.ok
      ? { valid: true }
      : { valid: false, message: result.problems[0]?.message };
  };
  const outcome = (run: () => unknown) => {
    try {
      return run();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      return { errorName: error.name, errorMessage: error.message };
    }
  };

  it.each(fixtures)(
    'preserves validation and exception priority for %j',
    (content) => {
      expect(outcome(() => validateProjectSpecYaml(content))).toEqual(
        outcome(() => previousValidation(content)),
      );
    },
  );

  it('returns the same JavaScript graph as the previous parser', () => {
    const content =
      'defaults: &info {title: Anchored, version: 1.0.0}\ninfo: *info';
    const result = parseProjectSpecYaml(content);
    expect(result.valid).toBe(true);
    if (result.valid)
      expect(result.document).toEqual(
        checkOpenApi(content, { level: 'syntax' }).document,
      );
  });

  it('tokenizes once and allows info extraction without parsing again', () => {
    const tokenize = vi.spyOn(Parser.prototype, 'parse');
    try {
      const result = parseProjectSpecYaml(
        'info: {title: Once, version: 1.0.0}',
      );
      expect(result.valid).toBe(true);
      if (result.valid)
        expect(parseOpenApiInfoFields(result.document).title).toBe('Once');
      expect(tokenize).toHaveBeenCalledTimes(1);
    } finally {
      tokenize.mockRestore();
    }
  });
});
