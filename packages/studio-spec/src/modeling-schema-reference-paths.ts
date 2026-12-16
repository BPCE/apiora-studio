export type ModelingSchemaPath = (string | number)[];

const SCHEMA_MAPS = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);
const SCHEMA_CHILDREN = new Set([
  ...SCHEMA_MAPS,
  'allOf',
  'oneOf',
  'anyOf',
  'not',
  'if',
  'then',
  'else',
  'items',
  'prefixItems',
  'contains',
  'additionalProperties',
  'unevaluatedProperties',
  'additionalItems',
  'unevaluatedItems',
  'propertyNames',
  'contentSchema',
]);

/** Literal local schema references only; annotations, payload data and external $id scopes are opaque. */
export function modelingSchemaReferencePaths(
  document: unknown,
  name: string,
  schemaRoot = false,
): ModelingSchemaPath[] {
  const segment = name.replaceAll('~', '~0').replaceAll('/', '~1');
  const prefixes = [`#/components/schemas/${segment}`, `#/definitions/${segment}`];
  const pending = [
    { value: document, path: [] as ModelingSchemaPath, schema: schemaRoot, map: false },
  ];
  const seen = new WeakSet<object>();
  const paths: ModelingSchemaPath[] = [];
  while (pending.length) {
    const entry = pending.pop();
    if (!entry || !entry.value || typeof entry.value !== 'object' || seen.has(entry.value))
      continue;
    seen.add(entry.value);
    if (entry.schema && Object.hasOwn(entry.value, '$id')) continue;
    const array = Array.isArray(entry.value);
    for (const [key, value] of Object.entries(entry.value)) {
      if (
        !entry.map &&
        ([
          'example',
          'examples',
          'default',
          'const',
          'enum',
          'value',
          'info',
          'servers',
          'externalDocs',
          'securitySchemes',
        ].includes(key) ||
          key.startsWith('x-'))
      )
        continue;
      const path = [...entry.path, array ? Number(key) : key];
      if (
        (key === '$ref' || key === '$dynamicRef') &&
        typeof value === 'string' &&
        prefixes.some((prefix) => value === prefix || value.startsWith(`${prefix}/`))
      )
        paths.push(path);
      else if (value && typeof value === 'object') {
        if (entry.schema && !array && !entry.map && !SCHEMA_CHILDREN.has(key)) continue;
        pending.push({
          value,
          path,
          schema:
            entry.map || key === 'schema' || (entry.schema && (array || SCHEMA_CHILDREN.has(key))),
          map: SCHEMA_MAPS.has(key) || key === 'schemas',
        });
      }
    }
  }
  return paths;
}
