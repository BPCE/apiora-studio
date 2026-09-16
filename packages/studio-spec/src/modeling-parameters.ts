import { load } from "js-yaml";

import { collectPathTemplateParamNamesFromPaths } from "./paths";

export const APIORA_MODELING_PARAMETERS_KEY = "x-apiora-modeling-parameters";
export const APIORA_MODELING_PARAMETERS_VERSION = 1;

export const MODELING_PARAMETER_PRIMITIVE_TYPES = [
  "string",
  "integer",
  "number",
  "boolean",
] as const;

export type ModelingParameterPrimitiveType =
  (typeof MODELING_PARAMETER_PRIMITIVE_TYPES)[number];

export type ModelingParameterLocation = "query" | "path" | "header";

export const MODELING_PARAMETER_LOCATIONS = [
  "query",
  "path",
  "header",
] as const satisfies readonly ModelingParameterLocation[];

export const MODELING_PARAMETER_LOCATION_OPTIONS: readonly {
  value: ModelingParameterLocation;
  label: string;
}[] = [
  { value: "query", label: "Query" },
  { value: "path", label: "Path" },
  { value: "header", label: "Header" },
];

export interface ModelingParameter {
  id: string;
  name: string;
  type: ModelingParameterPrimitiveType;
  required: boolean;
  in: ModelingParameterLocation;
  description: string;
  format: string;
  example: string;
}

export interface ModelingParametersDoc {
  apioraModelingParametersVersion: number;
  parameters: ModelingParameter[];
}

export function createModelingParameterId(): string {
  return `param-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyModelingParameter(): ModelingParameter {
  return {
    id: createModelingParameterId(),
    name: "",
    type: "string",
    required: false,
    in: "query",
    description: "",
    format: "",
    example: "",
  };
}

export function createEmptyModelingParametersDoc(): ModelingParametersDoc {
  return {
    apioraModelingParametersVersion: APIORA_MODELING_PARAMETERS_VERSION,
    parameters: [],
  };
}

export function normalizeModelingParameter(
  param: ModelingParameter,
): ModelingParameter {
  const typeRaw = String(param.type || "string").toLowerCase();
  const type: ModelingParameterPrimitiveType =
    MODELING_PARAMETER_PRIMITIVE_TYPES.includes(
      typeRaw as ModelingParameterPrimitiveType,
    )
      ? (typeRaw as ModelingParameterPrimitiveType)
      : "string";

  const inRaw = String(param.in || "query").toLowerCase();
  const location: ModelingParameterLocation =
    inRaw === "path" || inRaw === "header" ? inRaw : "query";

  return {
    id: param.id || createModelingParameterId(),
    name: param.name ?? "",
    type,
    required: !!param.required,
    in: location,
    description: param.description ?? "",
    format: param.format ?? "",
    example: param.example ?? "",
  };
}

export function parseModelingParametersFromOpenApiYaml(
  content: string,
): ModelingParametersDoc {
  const doc = parseYamlDocument(content);
  if (!doc || !(APIORA_MODELING_PARAMETERS_KEY in doc)) {
    return createEmptyModelingParametersDoc();
  }
  return parseModelingParametersPayload(doc[APIORA_MODELING_PARAMETERS_KEY]);
}

export function serializeModelingParametersForExtension(
  doc: ModelingParametersDoc,
): Record<string, unknown> {
  return {
    apioraModelingParametersVersion: APIORA_MODELING_PARAMETERS_VERSION,
    parameters: doc.parameters.map((param) => normalizeModelingParameter(param)),
  };
}

/** Align Modeling path parameters with `{tokens}` in OpenAPI path keys. */
export function ensureModelingParametersFromPathTemplates(
  doc: ModelingParametersDoc,
  paths: unknown,
): ModelingParametersDoc {
  const names = collectPathTemplateParamNamesFromPaths(paths);
  const nameSet = new Set(names);
  const kept = doc.parameters.filter((param) => {
    if (param.in !== "path") {
      return true;
    }
    const name = param.name.trim();
    return Boolean(name) && nameSet.has(name);
  });
  const existing = new Set(
    kept
      .filter((param) => param.in === "path")
      .map((param) => param.name.trim()),
  );
  const extras: ModelingParameter[] = [];
  for (const name of names) {
    if (existing.has(name)) {
      continue;
    }
    existing.add(name);
    extras.push({
      ...createEmptyModelingParameter(),
      name,
      type: "string",
      required: true,
      in: "path",
    });
  }

  if (extras.length === 0 && kept.length === doc.parameters.length) {
    return doc;
  }

  return {
    ...doc,
    parameters: [...kept, ...extras],
  };
}

function parseModelingParametersPayload(raw: unknown): ModelingParametersDoc {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyModelingParametersDoc();
  }

  const record = raw as Record<string, unknown>;
  const parametersRaw = record["parameters"];
  const parameters: ModelingParameter[] = [];

  if (Array.isArray(parametersRaw)) {
    for (const entry of parametersRaw) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        continue;
      }
      const row = entry as Record<string, unknown>;
      parameters.push(
        normalizeModelingParameter({
          id: String(row["id"] ?? ""),
          name: String(row["name"] ?? ""),
          type: String(row["type"] ?? "string") as ModelingParameterPrimitiveType,
          required: !!row["required"],
          in: String(row["in"] ?? "query") as ModelingParameterLocation,
          description: String(row["description"] ?? ""),
          format: String(row["format"] ?? ""),
          example: String(row["example"] ?? ""),
        }),
      );
    }
  }

  return {
    apioraModelingParametersVersion: APIORA_MODELING_PARAMETERS_VERSION,
    parameters: parameters.filter((param) => param.id),
  };
}

function parseYamlDocument(content: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = load(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}
