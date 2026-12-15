import { describe, expect, it, vi } from 'vitest';
import * as yaml from 'yaml';

import {
  checkOpenApi,
  validateProjectSpecYaml,
  parseProjectSpecYaml,
  parseOpenApiInfoFields,
} from './index';

// Observe the public parse API while retaining the real YAML implementation.
vi.mock('yaml', async (importOriginal) => {
  const actual = await importOriginal<typeof yaml>();
  return {
    ...actual,
    parse: vi.fn(actual.parse),
    parseDocument: vi.fn(actual.parseDocument),
  };
});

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
    expect(result.problems.some((problem) => problem.code === 'oas-info-required')).toBe(true);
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
  // Each alias level multiplies references to the previous level, exceeding YAML's default expansion limit.
  const aliasLimitYaml = [
    'a: &a [x, x, x, x, x, x, x, x, x, x]',
    `b: &b [${Array(10).fill('*a').join(', ')}]`,
    `c: [${Array(20).fill('*b').join(', ')}]`,
  ].join('\n');
  const fixtures = [
    { name: 'empty input', content: '' },
    { name: 'whitespace', content: '   ' },
    { name: 'comment-only input', content: '# comment' },
    { name: 'null root', content: 'null' },
    { name: 'array root', content: '[]' },
    { name: 'scalar root', content: '42' },
    {
      name: 'minimal OpenAPI',
      content: 'openapi: 3.0.3\ninfo: {title: Demo, version: 1.0.0}\npaths: {}',
    },
    {
      name: 'syntactically valid but structurally invalid OpenAPI',
      content: 'openapi: invalid\ninfo: {title: 12}\npaths: []',
    },
    { name: 'empty mapping', content: '{}' },
    { name: 'null info', content: 'info: null' },
    { name: 'partial info', content: 'info: {description: details}' },
    { name: 'unclosed collection', content: 'info: {title: [unclosed}' },
    { name: 'duplicate mapping key', content: 'info: {title: A, title: B}' },
    { name: 'multiple documents', content: '---\ninfo: {}\n---\npaths: {}' },
    { name: 'unresolved alias', content: 'info: *missing' },
    {
      name: 'shared alias',
      content: 'defaults: &info {title: Anchored, version: 1.0.0}\ninfo: *info',
    },
    {
      name: 'recursive alias',
      content: 'self: &self {child: *self}\ninfo: {title: Recursive}',
    },
    {
      name: 'YAML 1.1 scalar conversions',
      content: '%YAML 1.1\n---\ninfo: {title: Demo, version: 1.0, description: yes}',
    },
    {
      name: 'explicit set tag',
      content: 'set: !!set {a: null, b: null}\ninfo: {title: Tagged}',
    },
    {
      name: 'unresolved document reference is not fetched during admission',
      content: 'external: {$ref: "missing.yaml#/Item"}\ninfo: {title: Reference}',
    },
    { name: 'alias expansion limit', content: aliasLimitYaml },
  ];

  const previousValidation = (content: string) => {
    if (!content.trim()) return { valid: false, message: 'Spec content must not be empty' };
    const result = checkOpenApi(content, { level: 'syntax' });
    return result.ok ? { valid: true } : { valid: false, message: result.problems[0]?.message };
  };
  const outcome = (run: () => unknown) => {
    try {
      return run();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      return { errorName: error.name, errorMessage: error.message };
    }
  };

  it.each(fixtures)('preserves validation and exception priority for $name', ({ content }) => {
    expect(outcome(() => validateProjectSpecYaml(content))).toEqual(
      outcome(() => previousValidation(content)),
    );
  });

  // Frozen pre-consolidation syntax behavior: two parses, original error priority and messages.
  const legacySyntax = (content: string) => {
    if (!content.trim()) return { ok: true, document: {}, problems: [] };
    const doc = yaml.parseDocument(content, { keepSourceTokens: true });
    const first = doc.errors[0];
    if (first)
      return {
        ok: false,
        document: null,
        problems: [
          {
            severity: 'error',
            code: 'yaml-parse',
            message: `Invalid YAML: ${first.message}`,
            line: first.linePos?.[0]?.line,
            column: first.linePos?.[0]?.col,
          },
        ],
      };
    const parsed: unknown = yaml.parse(content);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
      return {
        ok: false,
        document: null,
        problems: [
          {
            severity: 'error',
            code: 'yaml-root-object',
            message: 'Spec must be a YAML object (OpenAPI document)',
          },
        ],
      };
    return { ok: true, document: parsed, problems: [] };
  };

  it.each(fixtures)('preserves the original syntax result for $name', ({ content }) => {
    expect(outcome(() => checkOpenApi(content, { level: 'syntax' }))).toEqual(
      outcome(() => legacySyntax(content)),
    );
  });

  it('parses once even when many structural diagnostics need positions', () => {
    vi.mocked(yaml.parseDocument).mockClear();
    vi.mocked(yaml.parse).mockClear();
    const result = checkOpenApi(
      'openapi: 3.1.0\ninfo: {}\nservers: [null, {}, {}]\npaths: {"/orders": {get: false}}',
    );
    expect(result.problems.length).toBeGreaterThan(4);
    expect(yaml.parseDocument).toHaveBeenCalledTimes(1);
    expect(yaml.parse).not.toHaveBeenCalled();
  });

  it('returns the same JavaScript graph as the previous parser', () => {
    const content = 'defaults: &info {title: Anchored, version: 1.0.0}\ninfo: *info';
    const result = parseProjectSpecYaml(content);
    expect(result.valid).toBe(true);
    if (result.valid)
      expect(result.document).toEqual(checkOpenApi(content, { level: 'syntax' }).document);
  });

  it('parses once and extracts info without parsing again', () => {
    const parse = vi.mocked(yaml.parse);
    parse.mockClear();
    const result = parseProjectSpecYaml('info: {title: Once, version: 1.0.0}');
    expect(result.valid).toBe(true);
    if (result.valid) expect(parseOpenApiInfoFields(result.document).title).toBe('Once');
    expect(parse).toHaveBeenCalledTimes(1);
  });
});
