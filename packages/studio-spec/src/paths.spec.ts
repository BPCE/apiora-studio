import { describe, expect, it } from "vitest";

import { buildOpenApiSpecYaml, createEmptyOpenApiInfoForm } from "./info";
import {
  buildOpenApiPathsFromRows,
  createEmptyPathRow,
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
      { path: "/users", method: "GET", action: "List users" },
    ]);
  });

  it("builds paths object for OpenAPI document", () => {
    const paths = buildOpenApiPathsFromRows([
      { action: "Get item", method: "GET", path: "/items/{id}" },
    ]);

    expect(paths["/items/{id}"]).toMatchObject({
      get: {
        summary: "Get item",
        tags: ["API"],
      },
    });
  });

  it("merges paths into exported yaml", () => {
    const yaml = buildOpenApiSpecYaml(
      { ...createEmptyOpenApiInfoForm(), title: "API", version: "1.0.0" },
      "3.0.3",
      {
        paths: buildOpenApiPathsFromRows([
          { action: "Health", method: "GET", path: "/health" },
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
      },
      {
        action: "Publish monthly summary",
        method: "GET",
        path: "",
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
      { path: "/users", method: "GET", action: "List users" },
      { path: "", method: "GET", action: "Create user" },
      { path: "", method: "GET", action: "Archive user" },
    ]);
  });

  it("does not duplicate a Needs goal already used as a path action", () => {
    const yaml = `openapi: 3.0.3
info:
  title: Demo
  version: 1.0.0
paths:
  /uioui:
    get:
      summary: tete
      responses:
        '200':
          description: OK
`;

    const needs = createEmptyOpenApiNeedsForm();
    needs.whats[0]!.rows = [
      { how: "", inputs: "", outputs: "", goal: "tete" },
      { how: "", inputs: "", outputs: "", goal: "kkk" },
    ];

    expect(resolvePathRowsFromOpenApiYaml(yaml, needs)).toEqual([
      { path: "/uioui", method: "GET", action: "tete" },
      { path: "", method: "GET", action: "kkk" },
    ]);
  });
});
