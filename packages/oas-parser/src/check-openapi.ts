import { parse, parseDocument, YAMLParseError } from 'yaml';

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

export type ParseProjectSpecYamlResult =
  | { valid: true; document: Record<string, unknown> }
  | { valid: false; message: string };

export const parseProjectSpecYaml = (
  content: string,
): ParseProjectSpecYamlResult => {
  if (!content.trim()) {
    return { valid: false, message: 'Spec content must not be empty' };
  }

  let document: unknown;
  try {
    document = parse(content);
  } catch (error) {
    if (!(error instanceof YAMLParseError)) throw error;
    return { valid: false, message: `Invalid YAML: ${error.message}` };
  }

  if (
    document === null ||
    typeof document !== 'object' ||
    Array.isArray(document)
  ) {
    return {
      valid: false,
      message: 'Spec must be a YAML object (OpenAPI document)',
    };
  }

  return { valid: true, document: document as Record<string, unknown> };
};

export const validateProjectSpecYaml = (
  content: string,
): { valid: true } | { valid: false; message: string } => {
  const result = parseProjectSpecYaml(content);
  return result.valid ? { valid: true } : result;
};
