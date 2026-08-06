import { parse, parseDocument } from 'yaml';

import type { CheckProblem } from '@apiora/oas-diagnostics';

import { runStructuralChecks } from './structural-checks';

export type CheckLevel = 'syntax' | 'structural';

export interface CheckOpenApiOptions {
  level?: CheckLevel;
}

export interface CheckOpenApiResult {
  ok: boolean;
  document: Record<string, unknown> | null;
  problems: CheckProblem[];
}

export const checkOpenApi = (
  content: string,
  options: CheckOpenApiOptions = {},
): CheckOpenApiResult => {
  const level = options.level ?? 'structural';

  if (!content.trim()) {
    return { ok: true, document: {}, problems: [] };
  }

  const doc = parseDocument(content, { keepSourceTokens: true });
  if (doc.errors.length > 0) {
    const first = doc.errors[0]!;
    const linePos = first.linePos?.[0];
    return {
      ok: false,
      document: null,
      problems: [
        {
          severity: 'error',
          code: 'yaml-parse',
          message: `Invalid YAML: ${first.message}`,
          line: linePos?.line,
          column: linePos?.col,
        },
      ],
    };
  }

  const parsed = parse(content);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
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
  }

  const document = parsed as Record<string, unknown>;
  if (level === 'syntax') {
    return { ok: true, document, problems: [] };
  }

  const problems = runStructuralChecks(document, content);

  return {
    ok: problems.every((problem) => problem.severity !== 'error'),
    document,
    problems,
  };
};

export const validateProjectSpecYaml = (
  content: string,
): { valid: true } | { valid: false; message: string } => {
  if (!content.trim()) {
    return { valid: false, message: 'Spec content must not be empty' };
  }

  const result = checkOpenApi(content, { level: 'syntax' });
  if (result.ok) {
    return { valid: true };
  }

  return {
    valid: false,
    message: result.problems[0]?.message ?? 'Invalid OpenAPI YAML document',
  };
};
