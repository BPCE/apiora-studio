import {
  createModelingModelId,
  schemaRefMatchesModelName,
  type ModelingEndpointSchemaDoc,
  type ModelingField,
  type ModelingModel,
  type ModelingParameter,
} from '@apiora/studio-spec';

import {
  ENDPOINT_SCHEMA_TYPE_CLASS_MAP,
  MODEL_TYPE_CLASS_MAP,
} from './project-modeling.constants';

export function normalizedEndpointPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) {
    return '/';
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

export function routeLabelFromEndpointKey(
  key: string | null,
): { method: string; path: string } | null {
  if (!key) {
    return null;
  }
  const [method, ...pathParts] = key.split(':');
  return {
    method: method || 'GET',
    path: pathParts.join(':') || '/',
  };
}

export function modelTypeClass(type: string): string {
  return MODEL_TYPE_CLASS_MAP[type] ?? 'project-modeling__model-type--object';
}

export function endpointSchemaTypeClass(schema: ModelingEndpointSchemaDoc | null): string {
  const type = schema?.sourceMode === 'ref' ? 'model' : (schema?.type ?? 'object');
  return ENDPOINT_SCHEMA_TYPE_CLASS_MAP[type] ?? 'project-modeling__model-type--object';
}

export function endpointSchemaTypeLabel(
  schema: ModelingEndpointSchemaDoc | null,
  resolvedModelName: string | undefined,
): string {
  if (!schema) {
    return 'object';
  }
  if (schema.sourceMode === 'ref') {
    const resolvedName = resolvedModelName?.trim();
    if (resolvedName) {
      return resolvedName;
    }
    const ref = schema.schemaRef.trim();
    if (!ref) {
      return 'model';
    }
    const segment = ref.split('/').pop();
    return segment || 'model';
  }
  return schema.type ?? 'object';
}

export function findModelBySchemaRef(
  models: ModelingModel[],
  ref: string,
): ModelingModel | null {
  const normalizedRef = ref.trim();
  if (!normalizedRef) {
    return null;
  }
  return models.find((model) => schemaRefMatchesModelName(normalizedRef, model.name)) ?? null;
}

export function findModelIdByDeepLinkRef(
  models: ModelingModel[],
  ref: string,
): string | null {
  const model = models.find((item) => {
    const name = item.name.trim();
    return ref === `#/components/schemas/${name}` || ref.endsWith(`/${name}`);
  });
  return model?.id ?? null;
}

export function cloneFieldsForTreePreview(fields: ModelingField[]): ModelingField[] {
  return fields.map((field) => ({
    ...field,
    expanded: true,
    children: field.children?.length
      ? cloneFieldsForTreePreview(field.children)
      : field.children,
  }));
}

export function ensureUniqueModelIds(models: ModelingModel[]): ModelingModel[] {
  const seen = new Set<string>();
  return models.map((model) => {
    if (!seen.has(model.id)) {
      seen.add(model.id);
      return model;
    }
    const next = { ...model, id: createModelingModelId() };
    seen.add(next.id);
    return next;
  });
}

export function nextNumericModelName(models: ModelingModel[]): string {
  let max = 0;
  const pattern = /^Model(\d+)$/;
  for (const model of models) {
    const match = model.name.trim().match(pattern);
    if (!match) {
      continue;
    }
    const value = Number.parseInt(match[1], 10);
    if (value > max) {
      max = value;
    }
  }
  return `Model${max + 1}`;
}

export function nextNumericParameterName(parameters: ModelingParameter[]): string {
  let max = 0;
  for (const param of parameters) {
    const match = String(param.name).match(/^param(\d+)$/i);
    if (match) {
      max = Math.max(max, Number(match[1]));
    }
  }
  return `param${max + 1}`;
}
