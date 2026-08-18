import { describe, expect, it } from "vitest";

import { parseInfoFromOpenApiYaml, parseOpenApiSpecExtras } from "../info";
import {
  applyExportYamlToSpecState,
  buildProjectExportYaml,
  loadSpecSnapshotsFromYaml,
} from "../snapshots";
import { swagger2FromCanonical, swagger2ToCanonical } from "./swagger2-adapter";

const SWAGGER2_ORDERS = `swagger: "2.0"
info:
  title: Orders with lists
  version: 1.0.0
host: orders.example.com
basePath: /v1
schemes:
  - https
consumes:
  - application/json
produces:
  - application/json
x-vendor-env: demo
paths:
  /orders:
    post:
      summary: Create an order
      operationId: createOrder
      parameters:
        - name: body
          in: body
          required: true
          schema:
            $ref: "#/definitions/Order"
      responses:
        "201":
          description: Created order
          schema:
            $ref: "#/definitions/Order"
  /orders/{orderId}:
    get:
      summary: Get one order
      parameters:
        - name: orderId
          in: path
          required: true
          type: string
      responses:
        "200":
          description: Order
          schema:
            $ref: "#/definitions/Order"
securityDefinitions:
  BasicAuth:
    type: basic
security:
  - BasicAuth: []
definitions:
  Tag:
    type: object
    properties:
      name:
        type: string
        x-nullable: true
  Order:
    type: object
    required: [id, items]
    properties:
      id:
        type: string
      items:
        type: array
        items:
          $ref: "#/definitions/Tag"
`;

describe("swagger2 adapter", () => {
  it("canonicalizes definitions, body params, and host into OAS3 studio shape", () => {
    const extras = parseOpenApiSpecExtras(SWAGGER2_ORDERS);
    expect(extras.components.schemas).toHaveProperty("Order");
    expect(extras.passthrough?.["x-vendor-env"]).toBe("demo");
    expect(extras.passthrough?.["consumes"]).toEqual(["application/json"]);

    const post = (extras.paths["/orders"] as Record<string, unknown>)["post"] as Record<
      string,
      unknown
    >;
    const requestBody = post["requestBody"] as Record<string, unknown>;
    const content = requestBody["content"] as Record<string, unknown>;
    const json = content["application/json"] as Record<string, unknown>;
    const schema = json["schema"] as Record<string, unknown>;
    expect(schema["$ref"]).toBe("#/components/schemas/Order");

    const order = (extras.components.schemas as Record<string, unknown>)["Order"] as Record<
      string,
      unknown
    >;
    const properties = order["properties"] as Record<string, unknown>;
    const items = properties["items"] as Record<string, unknown>;
    const itemSchema = items["items"] as Record<string, unknown>;
    expect(itemSchema["$ref"]).toBe("#/components/schemas/Tag");

    const tag = (extras.components.schemas as Record<string, unknown>)["Tag"] as Record<
      string,
      unknown
    >;
    const tagProps = tag["properties"] as Record<string, unknown>;
    const name = tagProps["name"] as Record<string, unknown>;
    expect(name["nullable"]).toBe(true);
    expect(name["x-nullable"]).toBeUndefined();
  });

  it("parses swagger host into studio servers without inventing OAS3 defaults", () => {
    const info = parseInfoFromOpenApiYaml(SWAGGER2_ORDERS);
    expect(info.servers).toEqual([
      { url: "https://orders.example.com/v1", description: "" },
    ]);
  });

  it("round-trips swagger 2 without rewriting the file to OpenAPI 3", () => {
    const snapshots = loadSpecSnapshotsFromYaml(SWAGGER2_ORDERS);
    expect(snapshots.specIdentity).toEqual({ family: "swagger", version: "2.0" });
    expect(snapshots.specVersion).toBe("2.0");

    const yaml = buildProjectExportYaml(
      parseInfoFromOpenApiYaml(SWAGGER2_ORDERS),
      snapshots,
    );

    expect(yaml).toContain('swagger:');
    expect(yaml).toContain("2.0");
    expect(yaml).not.toContain("openapi:");
    expect(yaml).toContain("definitions:");
    expect(yaml).not.toContain("components:");
    expect(yaml).toContain("host: orders.example.com");
    expect(yaml).toContain("basePath: /v1");
    expect(yaml).toContain("in: body");
    expect(yaml).toContain("#/definitions/Order");
    expect(yaml).toContain("x-vendor-env: demo");
    expect(yaml).toContain("type: basic");
    expect(yaml).toContain("x-nullable: true");
  });

  it("accepts swagger 2 YAML in the code editor apply path", () => {
    const applied = applyExportYamlToSpecState(SWAGGER2_ORDERS, {
      needs: null,
      endpoints: null,
    });
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.snapshots.specVersion).toBe("2.0");
      expect(applied.snapshots.specIdentity?.family).toBe("swagger");
    }
  });

  it("keeps unknown swagger root keys in passthrough", () => {
    const canonical = swagger2ToCanonical({
      swagger: "2.0",
      info: { title: "A", version: "1" },
      paths: {},
      consumes: ["application/json"],
      "x-trace": true,
    });
    expect(canonical.passthrough["consumes"]).toEqual(["application/json"]);
    expect(canonical.passthrough["x-trace"]).toBe(true);

    const native = swagger2FromCanonical(
      canonical.document,
      canonical.identity,
      canonical.passthrough,
    );
    expect(native["swagger"]).toBe("2.0");
    expect(native["consumes"]).toEqual(["application/json"]);
    expect(native["x-trace"]).toBe(true);
    expect(native["openapi"]).toBeUndefined();
  });
});
