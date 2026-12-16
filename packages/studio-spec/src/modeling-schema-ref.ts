import { MODELING_SCHEMA_SOURCE } from './modeling-schema-source';
import { modelingSchemaReferencePaths } from './modeling-schema-reference-paths';
import { cloneSpecValue } from './spec-record';
import { assertSafeModelingGraph } from './modeling-graph-safety';
import type { ModelingEndpointSchemaDoc } from './modeling-endpoint-schema';
import { normalizeModelingEndpointSchemaDoc } from './modeling-endpoint-schema';
import type { ModelingEndpointSchemasDoc } from './modeling-endpoint-schemas';
import { type ModelingField, type ModelingModel, normalizeModelingField } from './modeling';

export function modelingSchemaRefForName(name: string): string {
  const trimmed = name.trim();
  return trimmed
    ? `#/components/schemas/${trimmed.replaceAll('~', '~0').replaceAll('/', '~1')}`
    : '';
}

export function schemaRefSegment(ref: string): string {
  return (ref.trim().split('/').pop() ?? '').replaceAll('~1', '/').replaceAll('~0', '~');
}

export function schemaRefMatchesModelName(ref: string, modelName: string): boolean {
  const name = modelName.trim().replaceAll('~', '~0').replaceAll('/', '~1');
  if (!name) return false;
  return [`#/components/schemas/${name}`, `#/definitions/${name}`].some(
    (prefix) => ref.trim() === prefix || ref.trim().startsWith(`${prefix}/`),
  );
}

export function renameModelingSchemaRef(ref: string, oldName: string, newName: string): string {
  if (!schemaRefMatchesModelName(ref, oldName)) return ref;
  const encoded = newName.trim().replaceAll('~', '~0').replaceAll('/', '~1');
  return ref.replace(
    /^(#\/(?:components\/schemas|definitions)\/)[^/]+/,
    (_, prefix: string) => prefix + encoded,
  );
}

export function renameModelingSchemaRefsInFields(
  fields: ModelingField[],
  oldName: string,
  newName: string,
): ModelingField[] {
  assertSafeModelingGraph(fields);
  return fields.map((field) => {
    const next: ModelingField = {
      ...field,
      fieldExtras: renameRawSchemaRefs(field.fieldExtras, oldName, newName),
    };
    const source = field[MODELING_SCHEMA_SOURCE];
    if (source)
      next[MODELING_SCHEMA_SOURCE] = {
        schema: renameRawSchemaRefs(source.schema, oldName, newName),
        projection: renameRawSchemaRefs(source.projection, oldName, newName),
      };
    if (field.type === 'model' && field.schemaRef) {
      next.schemaRef = renameModelingSchemaRef(field.schemaRef, oldName, newName);
    }
    if (field.children?.length) {
      next.children = renameModelingSchemaRefsInFields(field.children, oldName, newName);
    }
    return normalizeModelingField(next);
  });
}

export function renameModelingSchemaRefsInEndpointSchemaDoc(
  doc: ModelingEndpointSchemaDoc,
  oldName: string,
  newName: string,
): ModelingEndpointSchemaDoc {
  if (doc.sourceMode !== 'ref' || !doc.schemaRef.trim()) {
    return doc;
  }
  return normalizeModelingEndpointSchemaDoc({
    ...doc,
    schemaRef: renameModelingSchemaRef(doc.schemaRef, oldName, newName),
  });
}

export function renameModelingSchemaRefsInEndpointSchemasDoc(
  doc: ModelingEndpointSchemasDoc,
  oldName: string,
  newName: string,
): ModelingEndpointSchemasDoc {
  const schemas: Record<string, ModelingEndpointSchemaDoc> = {};
  for (const [key, value] of Object.entries(doc.schemas)) {
    schemas[key] = renameModelingSchemaRefsInEndpointSchemaDoc(value, oldName, newName);
  }
  return {
    ...doc,
    schemas,
  };
}

function resetEndpointSchemaFromBrokenRef(
  doc: ModelingEndpointSchemaDoc,
): ModelingEndpointSchemaDoc {
  return normalizeModelingEndpointSchemaDoc({
    ...doc,
    sourceMode: 'inline',
    type: 'object',
    schemaRef: '',
    fields: [],
  });
}

export function clearModelingSchemaRefsInFields(
  fields: ModelingField[],
  modelName: string,
): ModelingField[] {
  assertSafeModelingGraph(fields);
  return fields.map((field) => {
    const next: ModelingField = { ...field };
    if (
      field.type === 'model' &&
      field.schemaRef &&
      schemaRefMatchesModelName(field.schemaRef, modelName)
    ) {
      next.type = 'string';
      next.schemaRef = undefined;
    }
    if (field.children?.length) {
      next.children = clearModelingSchemaRefsInFields(field.children, modelName);
    }
    return normalizeModelingField(next);
  });
}

export function clearModelingSchemaRefsInEndpointSchemaDoc(
  doc: ModelingEndpointSchemaDoc,
  modelName: string,
): ModelingEndpointSchemaDoc {
  if (doc.sourceMode !== 'ref' || !schemaRefMatchesModelName(doc.schemaRef, modelName)) {
    return doc;
  }
  return resetEndpointSchemaFromBrokenRef(doc);
}

export function clearModelingSchemaRefsInEndpointSchemasDoc(
  doc: ModelingEndpointSchemasDoc,
  modelName: string,
): ModelingEndpointSchemasDoc {
  const schemas: Record<string, ModelingEndpointSchemaDoc> = {};
  for (const [key, value] of Object.entries(doc.schemas)) {
    schemas[key] = clearModelingSchemaRefsInEndpointSchemaDoc(value, modelName);
  }
  return {
    ...doc,
    schemas,
  };
}

export function schemaRefMatchesPassthroughName(
  ref: string,
  passthroughSchemaName: string,
): boolean {
  const segment = schemaRefSegment(ref);
  const name = passthroughSchemaName.trim();
  if (!segment || !name) {
    return false;
  }
  return segment === name || ref.trim() === modelingSchemaRefForName(name);
}

export function endpointSchemaRefResolves(
  ref: string,
  models: ModelingModel[],
  passthroughSchemaNames: string[] = [],
): boolean {
  if (models.some((model) => schemaRefMatchesModelName(ref, model.name))) {
    return true;
  }
  return passthroughSchemaNames.some((name) => schemaRefMatchesPassthroughName(ref, name));
}

/** Repair stale $ref paths when the target model no longer exists. */
export function reconcileUnresolvedModelingSchemaRefs(
  models: ModelingModel[],
  doc: ModelingEndpointSchemasDoc,
  passthroughSchemaNames: string[] = [],
): ModelingEndpointSchemasDoc {
  const schemas: Record<string, ModelingEndpointSchemaDoc> = {};

  for (const [key, value] of Object.entries(doc.schemas)) {
    if (
      value.sourceMode === 'ref' &&
      value.schemaRef.trim() &&
      !endpointSchemaRefResolves(value.schemaRef, models, passthroughSchemaNames)
    ) {
      // Missing targets are diagnostics, not permission to replace a user schema.
      schemas[key] = value;
      continue;
    }
    schemas[key] = value;
  }

  return {
    ...doc,
    schemas,
  };
}

export function reconcileOrphanModelingSchemaRefsInFields(
  fields: ModelingField[],
  models: ModelingModel[],
  passthroughSchemaNames: string[] = [],
): ModelingField[] {
  assertSafeModelingGraph(fields);
  return fields.map((field) => {
    const next: ModelingField = { ...field };
    if (
      field.type === 'model' &&
      field.schemaRef?.trim() &&
      !endpointSchemaRefResolves(field.schemaRef, models, passthroughSchemaNames)
    ) {
      // Preserve unresolved references for Code Editor and linter diagnostics.
    }
    if (field.children?.length) {
      next.children = reconcileOrphanModelingSchemaRefsInFields(
        field.children,
        models,
        passthroughSchemaNames,
      );
    }
    return normalizeModelingField(next);
  });
}

/** Refresh imported provenance as well as visible references after an intentional model rename. */
export function renameModelingModelSchemaRefs(
  model: ModelingModel,
  oldName: string,
  newName: string,
): ModelingModel {
  const source = model[MODELING_SCHEMA_SOURCE];
  return {
    ...model,
    fields: renameModelingSchemaRefsInFields(model.fields, oldName, newName),
    schemaExtras: renameRawSchemaRefs(model.schemaExtras, oldName, newName),
    ...(source
      ? {
          [MODELING_SCHEMA_SOURCE]: {
            schema: renameRawSchemaRefs(source.schema, oldName, newName),
            projection: renameRawSchemaRefs(source.projection, oldName, newName),
          },
        }
      : {}),
  };
}

function renameRawSchemaRefs<T>(schema: T, oldName: string, newName: string): T {
  const paths = modelingSchemaReferencePaths(schema, oldName, true);
  if (!paths.length) return schema;
  const copy = cloneSpecValue(schema);
  const encoded = newName.replaceAll('~', '~0').replaceAll('/', '~1');
  for (const path of paths) {
    let node: unknown = copy;
    for (const key of path.slice(0, -1)) {
      if (!node || typeof node !== 'object') break;
      node = (node as Record<string | number, unknown>)[key];
    }
    const key = path.at(-1);
    if (!node || typeof node !== 'object' || key === undefined) continue;
    const value = (node as Record<string | number, unknown>)[key];
    if (typeof value === 'string')
      Object.defineProperty(node, key, {
        value: value.replace(
          /^(#\/(?:components\/schemas|definitions)\/)[^/]+/,
          (_, prefix: string) => prefix + encoded,
        ),
        writable: true,
        enumerable: true,
        configurable: true,
      });
  }
  return copy;
}
