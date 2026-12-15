import { spectralPathToJsonPointer, createYamlPositionResolver } from '@apiora/oas-diagnostics';

import type { CheckProblem, YamlPositionResolver } from '@apiora/oas-diagnostics';
import type { Document } from 'yaml';

import { detectSpecIdentity } from './spec-identity';

const HTTP_OPS = ['get', 'put', 'post', 'delete', 'patch', 'options', 'head', 'trace'] as const;

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const attachRow = (
  problem: CheckProblem,
  resolveLine: YamlPositionResolver,
  pathParts: Array<string | number>,
): CheckProblem => {
  const pointer = spectralPathToJsonPointer(pathParts);
  const line = resolveLine(pointer);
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

const lintServers = (
  doc: Record<string, unknown>,
  resolveLine: YamlPositionResolver,
  out: CheckProblem[],
): void => {
  if (doc.servers === undefined) {
    return;
  }

  if (!Array.isArray(doc.servers)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-servers-array',
          message: '"servers" must be an array when present.',
        },
        resolveLine,
        ['servers'],
      ),
    );
    return;
  }

  doc.servers.forEach((server, index) => {
    if (!server || typeof server !== 'object' || Array.isArray(server)) {
      out.push(
        attachRow(
          {
            severity: 'error',
            code: 'oas-servers-item-object',
            message: 'Each "servers" entry must be an object.',
          },
          resolveLine,
          ['servers', index],
        ),
      );
      return;
    }

    const record = server as Record<string, unknown>;
    if (!isNonEmptyString(record.url)) {
      out.push(
        attachRow(
          {
            severity: 'error',
            code: 'oas-servers-url',
            message: 'Each "servers" entry must define a non-empty "url".',
          },
          resolveLine,
          ['servers', index, 'url'],
        ),
      );
    }
  });
};

const lintPaths = (
  doc: Record<string, unknown>,
  resolveLine: YamlPositionResolver,
  out: CheckProblem[],
): void => {
  if (doc.paths === undefined) {
    return;
  }

  if (!doc.paths || typeof doc.paths !== 'object' || Array.isArray(doc.paths)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-paths-object',
          message: '"paths" must be an object when present.',
        },
        resolveLine,
        ['paths'],
      ),
    );
    return;
  }

  const paths = doc.paths as Record<string, unknown>;
  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object' || Array.isArray(pathItem)) {
      out.push(
        attachRow(
          {
            severity: 'error',
            code: 'oas-path-item-object',
            message: `Path "${pathKey}" must be an object.`,
          },
          resolveLine,
          ['paths', pathKey],
        ),
      );
      continue;
    }

    const item = pathItem as Record<string, unknown>;
    for (const operation of HTTP_OPS) {
      if (!(operation in item)) {
        continue;
      }

      const operationObject = item[operation];
      if (
        !operationObject ||
        typeof operationObject !== 'object' ||
        Array.isArray(operationObject)
      ) {
        out.push(
          attachRow(
            {
              severity: 'error',
              code: 'oas-operation-object',
              message: `Operation "${operation}" on "${pathKey}" must be an object.`,
            },
            resolveLine,
            ['paths', pathKey, operation],
          ),
        );
      }
    }
  }
};

const lintSwagger2 = (
  doc: Record<string, unknown>,
  resolveLine: YamlPositionResolver,
  out: CheckProblem[],
): void => {
  if (
    doc.definitions !== undefined &&
    (!doc.definitions || typeof doc.definitions !== 'object' || Array.isArray(doc.definitions))
  ) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'swagger-definitions-object',
          message: '"definitions" must be an object when present.',
        },
        resolveLine,
        ['definitions'],
      ),
    );
  }

  if (doc.host !== undefined && !isNonEmptyString(doc.host)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'swagger-host-string',
          message: '"host" must be a non-empty string when present.',
        },
        resolveLine,
        ['host'],
      ),
    );
  }

  if (doc.basePath !== undefined && !isNonEmptyString(doc.basePath)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'swagger-basepath-string',
          message: '"basePath" must be a non-empty string when present.',
        },
        resolveLine,
        ['basePath'],
      ),
    );
  }
};

export const runStructuralChecks = (
  doc: Record<string, unknown>,
  rawYaml: string,
  parsed?: Document,
): CheckProblem[] => {
  const resolveLine = createYamlPositionResolver(rawYaml, parsed);
  const out: CheckProblem[] = [];
  const identity = detectSpecIdentity(doc);
  const hasSwagger = identity.family === 'swagger';
  const hasOpenapi = isNonEmptyString(doc.openapi);
  const hasSwaggerField = typeof doc.swagger === 'string' || typeof doc.swagger === 'number';

  if (!hasOpenapi && !hasSwaggerField) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-openapi-version',
          message: 'Missing or empty version field (expected "openapi" 3.x or "swagger" 2.0).',
        },
        resolveLine,
        ['openapi'],
      ),
    );
  }

  if (!doc.info || typeof doc.info !== 'object' || Array.isArray(doc.info)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-info-required',
          message: 'Missing required "info" object.',
        },
        resolveLine,
        ['info'],
      ),
    );
    return out;
  }

  const info = doc.info as Record<string, unknown>;
  if (!isNonEmptyString(info.title)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-info-title',
          message: 'Missing required "info.title".',
        },
        resolveLine,
        ['info', 'title'],
      ),
    );
  }

  if (!isNonEmptyString(info.version)) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-info-version',
          message: 'Missing required "info.version".',
        },
        resolveLine,
        ['info', 'version'],
      ),
    );
  }

  if (hasSwagger) {
    lintSwagger2(doc, resolveLine, out);
  } else {
    lintServers(doc, resolveLine, out);
  }
  lintPaths(doc, resolveLine, out);

  if (doc.tags !== undefined && !Array.isArray(doc.tags)) {
    out.push(
      attachRow(
        {
          severity: 'warn',
          code: 'oas-tags-array',
          message: '"tags" must be an array when present.',
        },
        resolveLine,
        ['tags'],
      ),
    );
  }

  if (
    !hasSwagger &&
    doc.components !== undefined &&
    (!doc.components || typeof doc.components !== 'object' || Array.isArray(doc.components))
  ) {
    out.push(
      attachRow(
        {
          severity: 'error',
          code: 'oas-components-object',
          message: '"components" must be an object when present.',
        },
        resolveLine,
        ['components'],
      ),
    );
  }

  return out;
};
