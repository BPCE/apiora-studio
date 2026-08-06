import type { ModelingEndpointSchemaDoc } from "./modeling-endpoint-schema";
import { normalizeModelingEndpointSchemaDoc } from "./modeling-endpoint-schema";
import type { ModelingEndpointSchemasDoc } from "./modeling-endpoint-schemas";
import { type ModelingField, type ModelingModel, normalizeModelingField } from "./modeling";

export function modelingSchemaRefForName(name: string): string {
  const trimmed = name.trim();
  return trimmed ? `#/components/schemas/${trimmed}` : "";
}

export function schemaRefSegment(ref: string): string {
  return ref.trim().split("/").pop() ?? "";
}

export function schemaRefMatchesModelName(ref: string, modelName: string): boolean {
  const segment = schemaRefSegment(ref);
  const name = modelName.trim();
  if (!segment || !name) {
    return false;
  }
  return segment === name || ref.trim() === modelingSchemaRefForName(name);
}

export function renameModelingSchemaRef(
  ref: string,
  oldName: string,
  newName: string,
): string {
  if (!schemaRefMatchesModelName(ref, oldName)) {
    return ref;
  }
  return modelingSchemaRefForName(newName);
}

export function renameModelingSchemaRefsInFields(
  fields: ModelingField[],
  oldName: string,
  newName: string,
): ModelingField[] {
  return fields.map((field) => {
    const next: ModelingField = { ...field };
    if (field.type === "model" && field.schemaRef) {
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
  if (doc.sourceMode !== "ref" || !doc.schemaRef.trim()) {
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
    sourceMode: "inline",
    type: "object",
    schemaRef: "",
    fields: [],
  });
}

export function clearModelingSchemaRefsInFields(
  fields: ModelingField[],
  modelName: string,
): ModelingField[] {
  return fields.map((field) => {
    const next: ModelingField = { ...field };
    if (
      field.type === "model" &&
      field.schemaRef &&
      schemaRefMatchesModelName(field.schemaRef, modelName)
    ) {
      next.type = "string";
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
  if (doc.sourceMode !== "ref" || !schemaRefMatchesModelName(doc.schemaRef, modelName)) {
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
      value.sourceMode === "ref" &&
      value.schemaRef.trim() &&
      !endpointSchemaRefResolves(value.schemaRef, models, passthroughSchemaNames)
    ) {
      schemas[key] = resetEndpointSchemaFromBrokenRef(value);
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
  return fields.map((field) => {
    const next: ModelingField = { ...field };
    if (
      field.type === "model" &&
      field.schemaRef?.trim() &&
      !endpointSchemaRefResolves(field.schemaRef, models, passthroughSchemaNames)
    ) {
      next.type = "string";
      next.schemaRef = undefined;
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
