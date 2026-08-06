const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace']);

export const decodeJsonPointerSegment = (segment: string): string =>
  segment.replace(/~1/g, '/').replace(/~0/g, '~');

export type PathsLintPointer =
  | { kind: 'paths-root' }
  | { kind: 'path'; openApiPath: string; property?: string }
  | {
      kind: 'operation';
      openApiPath: string;
      method: string;
      property?: string;
    };

export const parsePathsLintPointer = (jsonPointer: string): PathsLintPointer | null => {
  const trimmed = jsonPointer.trim().toLowerCase();
  if (!trimmed.includes('paths')) {
    return null;
  }

  const segments = jsonPointer.trim().replace(/^#\/?/, '').split('/').filter(Boolean);

  const pathsIndex = segments.findIndex((segment) => segment.toLowerCase() === 'paths');
  if (pathsIndex < 0) {
    return null;
  }

  const encodedPath = segments[pathsIndex + 1];
  if (!encodedPath) {
    return { kind: 'paths-root' };
  }

  const openApiPath = decodeJsonPointerSegment(encodedPath);
  const maybeMethod = segments[pathsIndex + 2]?.toLowerCase();

  if (maybeMethod && HTTP_METHODS.has(maybeMethod)) {
    return {
      kind: 'operation',
      openApiPath,
      method: maybeMethod.toUpperCase(),
      property: segments[pathsIndex + 3],
    };
  }

  return {
    kind: 'path',
    openApiPath,
    property: segments[pathsIndex + 2],
  };
};

export interface SchemaLintPointer {
  schemaName: string;
  propertyPath: string[];
}

export const parseSchemaLintPointer = (jsonPointer: string): SchemaLintPointer | null => {
  const trimmed = jsonPointer.trim().toLowerCase();
  if (!trimmed.includes('/components/schemas')) {
    return null;
  }

  const segments = jsonPointer.trim().replace(/^#\/?/, '').split('/').filter(Boolean);

  const schemasIndex = segments.findIndex(
    (segment, index) =>
      segment.toLowerCase() === 'schemas' && segments[index - 1]?.toLowerCase() === 'components',
  );
  if (schemasIndex < 0 || !segments[schemasIndex + 1]) {
    return null;
  }

  const schemaName = decodeJsonPointerSegment(segments[schemasIndex + 1]);
  const tail = segments.slice(schemasIndex + 2);
  const propertiesIndex = tail.findIndex((segment) => segment.toLowerCase() === 'properties');

  const propertyPath =
    propertiesIndex >= 0
      ? tail
          .slice(propertiesIndex + 1)
          .filter((segment) => segment.toLowerCase() !== 'properties')
          .map(decodeJsonPointerSegment)
      : [];

  return { schemaName, propertyPath };
};
