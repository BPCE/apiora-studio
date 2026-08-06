import { describe, expect, it } from "vitest";

import {
  buildOpenApiSchemaFromModelingEndpointDoc,
  createEmptyModelingEndpointSchemaDoc,
  endpointKeyFromParts,
  isModelingEndpointSchemaDocEmpty,
  modelingEndpointSchemaLabel,
} from "./modeling-endpoint-schema";
import {
  createEmptyModelingParametersDoc,
  normalizeModelingParameter,
  serializeModelingParametersForExtension,
} from "./modeling-parameters";
import {
  createEmptyModelingEndpointSchemasDoc,
  serializeModelingRequestBodiesForExtension,
} from "./modeling-request-bodies";

describe("modeling-endpoint-schema", () => {
  it("builds $ref schema from ref mode doc", () => {
    const doc = createEmptyModelingEndpointSchemaDoc();
    doc.sourceMode = "ref";
    doc.schemaRef = "#/components/schemas/User";
    expect(buildOpenApiSchemaFromModelingEndpointDoc(doc)).toEqual({
      $ref: "#/components/schemas/User",
    });
    expect(modelingEndpointSchemaLabel(doc)).toBe("#/components/schemas/User");
  });

  it("detects empty docs", () => {
    expect(isModelingEndpointSchemaDocEmpty(null)).toBe(true);
    expect(isModelingEndpointSchemaDocEmpty(createEmptyModelingEndpointSchemaDoc())).toBe(
      true,
    );
  });

  it("formats endpoint keys", () => {
    expect(endpointKeyFromParts("get", "/users")).toBe("GET:/users");
  });

  it("preserves schemaExtras on inline endpoint schema rebuild", () => {
    const doc = createEmptyModelingEndpointSchemaDoc();
    doc.schemaExtras = {
      title: "Inline Body",
      "x-apiora-note": "kept",
    };
    doc.fields = [
      {
        id: "f1",
        name: "name",
        type: "string",
        required: true,
        readOnly: false,
        writeOnly: false,
        nullable: false,
        deprecated: false,
        description: "",
        format: "",
        example: "",
        fieldDefault: "",
        enumText: "",
        minimum: "",
        maximum: "",
        exclusiveMinimum: false,
        exclusiveMaximum: false,
        multipleOf: "",
        minLength: "",
        maxLength: "",
        pattern: "",
      },
    ];

    expect(buildOpenApiSchemaFromModelingEndpointDoc(doc)).toMatchObject({
      title: "Inline Body",
      "x-apiora-note": "kept",
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
    });
  });
});

describe("modeling extensions", () => {
  it("serializes request bodies extension", () => {
    const doc = createEmptyModelingEndpointSchemasDoc();
    doc.schemas["POST:/users"] = {
      ...createEmptyModelingEndpointSchemaDoc(),
      sourceMode: "ref",
      schemaRef: "#/components/schemas/UserInput",
    };
    const payload = serializeModelingRequestBodiesForExtension(doc);
    expect(payload["schemas"]).toBeTruthy();
  });

  it("serializes parameters extension", () => {
    const doc = createEmptyModelingParametersDoc();
    doc.parameters.push(
      normalizeModelingParameter({
        id: "param-1",
        name: "userId",
        type: "string",
        required: true,
        in: "path",
        description: "User id",
        format: "",
        example: "",
      }),
    );
    const payload = serializeModelingParametersForExtension(doc);
    expect(Array.isArray(payload["parameters"])).toBe(true);
  });
});
