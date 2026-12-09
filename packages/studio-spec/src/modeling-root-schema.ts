import { buildFieldSchema } from './modeling-schema-build';
import { tryParseModelFromSchema } from './modeling-schema-parse';
import { MODELING_SCHEMA_SOURCE } from './modeling-schema-source';
import { isLeafModelingModelType, normalizeModelingField } from './modeling-form';
import type { ModelingField, ModelingModel } from './modeling-types';

/** Adapt an explicit root-schema edit without changing model identity or native provenance. */
export function updateModelingRootSchema(
  model: ModelingModel,
  field: ModelingField,
): ModelingModel | null {
  const parsed = tryParseModelFromSchema(model.name, buildFieldSchema(field));
  if (!parsed) return null;
  return {
    ...parsed,
    id: model.id,
    shared: model.shared,
    exemple: model.exemple,
    fields: isLeafModelingModelType(parsed.type)
      ? [{ ...normalizeModelingField(field), isSchema: true }]
      : parsed.fields,
    [MODELING_SCHEMA_SOURCE]: model[MODELING_SCHEMA_SOURCE],
  };
}
