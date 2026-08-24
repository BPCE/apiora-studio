import { spectralPathToJsonPointer, yamlLineForPointer } from '@apiora/oas-diagnostics';
import type { CheckProblem } from '@apiora/oas-diagnostics';

import type { OasCheckRuleset, StyleRuleToggle } from './rulesets';

const HTTP_OPS = [
  'get',
  'put',
  'post',
  'delete',
  'patch',
  'options',
  'head',
  'trace',
] as const;

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const attachRow = (
  problem: CheckProblem,
  rawYaml: string,
  pathParts: Array<string | number>,
): CheckProblem => {
  const pointer = spectralPathToJsonPointer(pathParts);
  const line = yamlLineForPointer(rawYaml, pointer);
  if (line == null) {
    return { ...problem, path: pointer };
  }

  return {
    ...problem,
    path: pointer,
    line: line + 1,
    column: 1,
  };
};

const pushIfEnabled = (
  out: CheckProblem[],
  rule: StyleRuleToggle,
  rawYaml: string,
  pathParts: Array<string | number>,
  code: string,
  message: string,
): void => {
  if (!rule.enabled) {
    return;
  }
  out.push(
    attachRow(
      {
        severity: rule.severity,
        code,
        message,
      },
      rawYaml,
      pathParts,
    ),
  );
};

export const runStyleChecks = (
  document: Record<string, unknown>,
  rawYaml: string,
  ruleset: OasCheckRuleset,
): CheckProblem[] => {
  const out: CheckProblem[] = [];
  const paths = document['paths'];
  if (!isPlainObject(paths)) {
    return out;
  }

  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!isPlainObject(pathItem)) {
      continue;
    }

    for (const method of HTTP_OPS) {
      if (!(method in pathItem)) {
        continue;
      }

      const operation = pathItem[method];
      if (!isPlainObject(operation)) {
        continue;
      }

      const operationPath = ['paths', pathKey, method];

      if (!isNonEmptyString(operation['operationId'])) {
        pushIfEnabled(
          out,
          ruleset.requireOperationId,
          rawYaml,
          operationPath,
          'operation-operationId',
          'Operation must have "operationId".',
        );
      }

      if (!isNonEmptyString(operation['summary'])) {
        pushIfEnabled(
          out,
          ruleset.requireSummary,
          rawYaml,
          operationPath,
          'operation-summary',
          'Operation should have "summary".',
        );
      }

      const tags = operation['tags'];
      if (!Array.isArray(tags) || tags.length === 0) {
        pushIfEnabled(
          out,
          ruleset.requireTags,
          rawYaml,
          operationPath,
          'operation-tags',
          'Operation should define at least one tag.',
        );
      }

      const responses = isPlainObject(operation['responses']) ? operation['responses'] : {};
      const has4xx = Object.keys(responses).some((status) => /^4\d\d$/.test(status));
      if (!has4xx) {
        pushIfEnabled(
          out,
          ruleset.require4xx,
          rawYaml,
          [...operationPath, 'responses'],
          'operation-4xx-response',
          'Operation should define at least one 4xx response.',
        );
      }
    }
  }

  return out;
};
