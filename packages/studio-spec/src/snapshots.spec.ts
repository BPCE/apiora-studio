import { describe, expect, it } from "vitest";

import { createEmptyEndpointsDoc } from "./endpoints";
import {
  createEmptyOpenApiInfoForm,
  parseInfoFromOpenApiYaml,
} from "./info";
import {
  APIORA_NEEDS_EXTENSION_KEY,
  createEmptyOpenApiNeedsForm,
} from "./needs";
import {
  applyExportYamlToSpecState,
  buildProjectExportYaml,
  loadSpecSnapshotsFromYaml,
} from "./snapshots";

describe("openapi-project-spec-snapshots", () => {
  const studio = {
    needs: createEmptyOpenApiNeedsForm(),
    endpoints: createEmptyEndpointsDoc(),
  };

  it("builds export yaml without x-apiora keys", () => {
    const yaml = buildProjectExportYaml(createEmptyOpenApiInfoForm(), {
      specVersion: "3.0.3",
      specExtras: { paths: {}, components: { schemas: {} } },
      needs: studio.needs,
      endpoints: studio.endpoints,
    });
    expect(yaml).toContain("openapi:");
    expect(yaml).not.toContain(`${APIORA_NEEDS_EXTENSION_KEY}:`);
    expect(yaml).not.toContain("x-apiora-endpoints:");
  });

  it("exports swagger 2 without upgrading to OpenAPI 3", () => {
    const yaml = `swagger: "2.0"
info:
  title: Legacy
  version: 1.0.0
host: api.example.com
paths:
  /ping:
    get:
      responses:
        "200":
          description: ok
`;
    const snapshots = loadSpecSnapshotsFromYaml(yaml);
    const exported = buildProjectExportYaml(parseInfoFromOpenApiYaml(yaml), snapshots);
    expect(exported).toContain("swagger:");
    expect(exported).not.toMatch(/^openapi:/m);
    expect(exported).toContain("host: api.example.com");
  });

  it("preserves studio snapshots when applying export yaml", () => {
    const needs = createEmptyOpenApiNeedsForm();
    needs.whos = "Partners";
    const applied = applyExportYamlToSpecState(
      "openapi: 3.0.3\ninfo:\n  title: T\n  version: 1.0.0\n",
      { needs, endpoints: createEmptyEndpointsDoc() },
    );
    expect(applied.ok).toBe(true);
    if (applied.ok) {
      expect(applied.snapshots.needs).toBe(needs);
    }
  });

  it("rejects invalid yaml when applying export edit", () => {
    expect(applyExportYamlToSpecState("not: valid: [", studio).ok).toBe(false);
  });

  it("round-trips unknown OAS3 root keys", () => {
    const yaml = `openapi: 3.0.3
info:
  title: T
  version: 1.0.0
paths: {}
externalDocs:
  url: https://example.com/docs
`;
    const snapshots = loadSpecSnapshotsFromYaml(yaml);
    expect(snapshots.specExtras.passthrough?.["externalDocs"]).toEqual({
      url: "https://example.com/docs",
    });
    const exported = buildProjectExportYaml(parseInfoFromOpenApiYaml(yaml), snapshots);
    expect(exported).toContain("externalDocs:");
    expect(exported).toContain("url: https://example.com/docs");
  });

  it("hydrates path template params into modeling and endpoints", () => {
    const yaml = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users/{userId}:
    get:
      summary: Get user
      responses:
        "200":
          description: Success
`;
    const snapshots = loadSpecSnapshotsFromYaml(yaml);
    expect(snapshots.modelingParameters.parameters).toEqual([
      expect.objectContaining({ name: "userId", in: "path", required: true }),
    ]);
    expect(snapshots.endpoints?.endpoints[0]?.params.path).toEqual([
      expect.objectContaining({ name: "userId", required: true }),
    ]);
    expect(
      (
        snapshots.specExtras.paths["/users/{userId}"] as {
          get: { parameters: unknown[] };
        }
      ).get.parameters,
    ).toEqual([
      expect.objectContaining({ name: "userId", in: "path", required: true }),
    ]);
  });

  it("realigns stale endpoints and modeling params onto current paths", () => {
    const yaml = `openapi: 3.0.3
info:
  title: test
  version: 1.0.0
paths:
  /users:
    get:
      summary: GET User By ID
      responses:
        "200":
          description: Success
x-apiora-endpoints:
  apioraEndpointsVersion: 1
  endpoints:
    - id: ep-stale
      method: GET
      path: /users/{userId}
      action: GET User By ID
      params:
        path:
          - name: userId
            type: string
            required: true
            description: ""
        headers: []
        query: []
x-apiora-modeling-parameters:
  apioraModelingParametersVersion: 1
  parameters:
    - id: param-stale
      name: userId
      type: string
      required: true
      in: path
      description: ""
      format: ""
      example: ""
`;
    const snapshots = loadSpecSnapshotsFromYaml(yaml);
    expect(snapshots.endpoints?.endpoints).toEqual([
      expect.objectContaining({
        id: "ep-stale",
        path: "/users",
        params: expect.objectContaining({ path: [] }),
      }),
    ]);
    expect(snapshots.modelingParameters.parameters).toEqual([]);
  });
});
