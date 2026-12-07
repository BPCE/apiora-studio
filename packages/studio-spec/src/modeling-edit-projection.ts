import { buildSchemaFromModel } from './modeling-schema-build';
import { buildOpenApiSchemaFromModelingEndpointDoc } from './modeling-endpoint-schema';
import type { ModelingModel } from './modeling-types';
import type { ModelingEndpointSchemaDoc } from './modeling-endpoint-schema';
import type { ModelingEndpointSchemasDoc } from './modeling-endpoint-schemas';
import type { ModelingParametersDoc } from './modeling-parameters';
import type { OpenApiDocument } from './info';
import type { ModelingEditContext } from './modeling-yaml-edit';
import type { ModelingYamlPath } from './modeling-yaml-order';
import { modelingEndpointSchemaPath } from './modeling-yaml-paths';

/** Derive only the selected editor's proposal; native neighbors never pass through a form builder. */
export function projectModelingEdit(input: {
  document: OpenApiDocument;
  context: ModelingEditContext;
  models: ModelingModel[];
  selectedModelId: string | null;
  passthroughSchemas: Record<string, unknown>;
  endpointSchema: ModelingEndpointSchemaDoc | null;
  requestBodies: ModelingEndpointSchemasDoc;
  responses: ModelingEndpointSchemasDoc;
  parameters: ModelingParametersDoc;
}): OpenApiDocument | null {
  const { document, context } = input;
  if (context.kind === 'model') {
    const path = document['swagger'] ? ['definitions'] : ['components', 'schemas'];
    const native = at(document, path) as Record<string, unknown> | undefined;
    const schemas: Record<string, unknown> = { ...input.passthroughSchemas };
    for (const model of input.models) {
      Object.defineProperty(schemas, model.name, {
        value:
          model.id === input.selectedModelId || !Object.hasOwn(native ?? {}, model.name)
            ? buildSchemaFromModel(model)
            : native?.[model.name],
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
    return replace(document, path, schemas) as OpenApiDocument;
  }
  if (context.kind === 'parameter')
    return { ...document, 'x-apiora-modeling-parameters': input.parameters };
  if (!('key' in context) || !context.key || !input.endpointSchema) return null;
  const path = modelingEndpointSchemaPath(document, context.kind, context.key);
  if (!path) return null;
  const schema = buildOpenApiSchemaFromModelingEndpointDoc(input.endpointSchema);
  const next = replace(document, path, schema) as OpenApiDocument;
  const extension =
    context.kind === 'requestBody'
      ? 'x-apiora-modeling-request-bodies'
      : 'x-apiora-modeling-responses';
  return {
    ...next,
    [extension]: context.kind === 'requestBody' ? input.requestBodies : input.responses,
  };
}

function at(value: unknown, path: ModelingYamlPath): unknown {
  for (const key of path) {
    if (!value || typeof value !== 'object') return undefined;
    value = (value as Record<string | number, unknown>)[key];
  }
  return value;
}

function replace(value: unknown, path: ModelingYamlPath, next: unknown): unknown {
  if (!path.length) return next;
  const [key, ...rest] = path;
  if (key === undefined) return value;
  if (Array.isArray(value) && typeof key === 'number') {
    const array = [...value];
    array[key] = replace(array[key], rest, next);
    return array;
  }
  const record = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  return { ...record, [key]: replace(record[key], rest, next) };
}
