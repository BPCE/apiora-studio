import type { ModelingFieldType } from "./modeling";

export type ModelingFieldBehavior = "readWrite" | "readOnly" | "writeOnly";

export const MODELING_SCALAR_FIELD_TYPES = [
  "string",
  "integer",
  "number",
  "boolean",
] as const satisfies readonly ModelingFieldType[];

export type ModelingScalarFieldType = (typeof MODELING_SCALAR_FIELD_TYPES)[number];

export const isScalarModelingFieldType = (
  type: ModelingFieldType,
): type is ModelingScalarFieldType =>
  (MODELING_SCALAR_FIELD_TYPES as readonly string[]).includes(type);

export const isNumericModelingFieldType = (
  type: ModelingFieldType,
): boolean => type === "integer" || type === "number";

export const MODELING_FIELD_FORMAT_OPTIONS: Record<
  ModelingScalarFieldType,
  readonly { value: string; label: string }[]
> = {
  string: [
    { value: "", label: "None" },
    { value: "date", label: "date" },
    { value: "date-time", label: "date-time" },
    { value: "time", label: "time" },
    { value: "email", label: "email" },
    { value: "uuid", label: "uuid" },
    { value: "uri", label: "uri" },
    { value: "hostname", label: "hostname" },
    { value: "ipv4", label: "ipv4" },
    { value: "ipv6", label: "ipv6" },
    { value: "password", label: "password" },
    { value: "byte", label: "byte" },
    { value: "binary", label: "binary" },
  ],
  integer: [
    { value: "", label: "None" },
    { value: "int32", label: "int32" },
    { value: "int64", label: "int64" },
  ],
  number: [
    { value: "", label: "None" },
    { value: "float", label: "float" },
    { value: "double", label: "double" },
  ],
  boolean: [{ value: "", label: "None" }],
};

export const MODELING_FIELD_BEHAVIOR_OPTIONS: readonly {
  value: ModelingFieldBehavior;
  label: string;
}[] = [
  { value: "readWrite", label: "Read/Write" },
  { value: "readOnly", label: "Read only" },
  { value: "writeOnly", label: "Write only" },
];

export const readModelingFieldBehavior = (
  field: Pick<ModelingFieldBehaviorSource, "readOnly" | "writeOnly">,
): ModelingFieldBehavior => {
  if (field.writeOnly) {
    return "writeOnly";
  }
  if (field.readOnly) {
    return "readOnly";
  }
  return "readWrite";
};

export const patchModelingFieldBehavior = (
  behavior: ModelingFieldBehavior,
): Pick<ModelingFieldBehaviorSource, "readOnly" | "writeOnly"> => {
  if (behavior === "readOnly") {
    return { readOnly: true, writeOnly: false };
  }
  if (behavior === "writeOnly") {
    return { readOnly: false, writeOnly: true };
  }
  return { readOnly: false, writeOnly: false };
};

interface ModelingFieldBehaviorSource {
  readOnly: boolean;
  writeOnly: boolean;
}
