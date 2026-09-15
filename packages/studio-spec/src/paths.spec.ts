import { describe, expect, it } from "vitest";

import { buildOpenApiSpecYaml, createEmptyOpenApiInfoForm } from "./info";
import {
  buildOpenApiPathsFromRows,
  createEmptyPathRow,
  type OpenApiPathRowForm,
  parsePathsFromOpenApiYaml,
  resolvePathRowsFromOpenApiPaths,
  resolvePathRowsFromOpenApiYaml,
} from "./paths";
import { createEmptyOpenApiNeedsForm } from "./needs";

describe("openapi-spec-paths.util", () => {
  it("returns one empty row when paths are missing", () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
`;

    expect(parsePathsFromOpenApiYaml(yaml)).toEqual([createEmptyPathRow()]);
  });

  it("resolves path rows from a parsed paths object without yaml", () => {
    const rows = resolvePathRowsFromOpenApiPaths(
      {
        "/users": {
          get: { summary: "List users", responses: { "200": { description: "OK" } } },
        },
      },
      null,
    );

    expect(rows).toEqual([
      { path: "/users", method: "GET", action: "List users", tag: "" },
    ]);
  });

  it("builds paths object for OpenAPI document", () => {
    const paths = buildOpenApiPathsFromRows([
      { action: "Get item", method: "GET", path: "/items/{id}", tag: "Items" },
    ]);

    expect(paths["/items/{id}"]).toMatchObject({
      get: {
        summary: "Get item",
      },
    });
    expect(
      (paths["/items/{id}"] as { get: Record<string, unknown> }).get["tags"],
    ).toBeUndefined();
  });

  it("preserves operation tags from previous paths", () => {
    const paths = buildOpenApiPathsFromRows(
      [{ action: "Get item", method: "GET", path: "/items/{id}", tag: "" }],
      {
        "/items/{id}": {
          get: {
            summary: "Old",
            tags: ["Items"],
            responses: { "200": { description: "OK" } },
          },
        },
      },
    );

    expect(paths["/items/{id}"]).toMatchObject({
      get: {
        summary: "Get item",
        tags: ["Items"],
      },
    });
  });

  it("omits operation tags when path row tag is empty", () => {
    const paths = buildOpenApiPathsFromRows([
      { action: "Health", method: "GET", path: "/health", tag: "" },
    ]);

    expect(paths["/health"]).toMatchObject({
      get: {
        summary: "Health",
      },
    });
    expect(
      (paths["/health"] as { get: Record<string, unknown> }).get["tags"],
    ).toBeUndefined();
  });

  it("reads the first operation tag into path rows", () => {
    const rows = resolvePathRowsFromOpenApiPaths(
      {
        "/orders": {
          get: {
            summary: "List orders",
            tags: ["Orders"],
            responses: { "200": { description: "OK" } },
          },
        },
      },
      null,
    );

    expect(rows).toEqual([
      { path: "/orders", method: "GET", action: "List orders", tag: "Orders" },
    ]);
  });

  it("merges paths into exported yaml", () => {
    const yaml = buildOpenApiSpecYaml(
      { ...createEmptyOpenApiInfoForm(), title: "API", version: "1.0.0" },
      "3.0.3",
      {
        paths: buildOpenApiPathsFromRows([
          { action: "Health", method: "GET", path: "/health", tag: "" },
        ]),
        components: { schemas: {} },
      },
    );

    expect(yaml).toContain("/health:");
    expect(yaml).toContain("summary: Health");
  });

  it("seeds path actions from Needs goals when OpenAPI paths are empty", () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths: {}
x-apiora-needs:
  apioraNeedsVersion: 1
  whos: Partners
  whats:
    - what: Share reports
      rows:
        - goal: Get validated risk analysis
        - goal: Publish monthly summary
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats = [
      {
        what: "Share reports",
        rows: [
          { how: "", inputs: "", outputs: "", goal: "Get validated risk analysis" },
          { how: "", inputs: "", outputs: "", goal: "Publish monthly summary" },
        ],
      },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      {
        action: "Get validated risk analysis",
        method: "GET",
        path: "",
        tag: "",
      },
      {
        action: "Publish monthly summary",
        method: "GET",
        path: "",
        tag: "",
      },
    ]);
  });

  it("keeps OpenAPI paths and appends unmet Needs goals as actions", () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /users:
    get:
      summary: List users
      responses:
        '200':
          description: OK
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats[0]!.rows = [
      { how: "", inputs: "", outputs: "", goal: "List users" },
      { how: "", inputs: "", outputs: "", goal: "Create user" },
      { how: "", inputs: "", outputs: "", goal: "Archive user" },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      { path: "/users", method: "GET", action: "List users", tag: "" },
      { path: "", method: "GET", action: "Create user", tag: "" },
      { path: "", method: "GET", action: "Archive user", tag: "" },
    ]);
  });

  it("does not duplicate a Needs goal already used as a path action", () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /reports:
    get:
      summary: List reports
      responses:
        '200':
          description: OK
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats[0]!.rows = [
      { how: "", inputs: "", outputs: "", goal: "List reports" },
      { how: "", inputs: "", outputs: "", goal: "Export report" },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      { path: "/reports", method: "GET", action: "List reports", tag: "" },
      { path: "", method: "GET", action: "Export report", tag: "" },
    ]);
  });

  it("tolerates path rows missing tag when building OpenAPI paths", () => {
    const paths = buildOpenApiPathsFromRows([
      { action: "List users", method: "GET", path: "/users" } as OpenApiPathRowForm,
    ]);

    expect(paths["/users"]).toMatchObject({
      get: {
        summary: "List users",
      },
    });
    expect(
      (paths["/users"] as { get: Record<string, unknown> }).get["tags"],
    ).toBeUndefined();
  });
});
