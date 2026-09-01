import { describe, expect, it } from "vitest";

import {
  buildGlobalSecurityArray,
  buildSecuritySchemesComponent,
  endpointSecurityKey,
  mergePathsWithSecurity,
  parseSecurityFromOpenApiYaml,
  type SecuritySchemeForm,
} from "./security";

describe("openapi-spec-security.util", () => {
  it("builds bearer and global security", () => {
    const schemes: SecuritySchemeForm[] = [
      {
        name: "BearerAuth",
        type: "http-bearer",
        apiKeyIn: "header",
        apiKeyName: "X-API-Key",
        oauthFlows: "clientCredentials",
        oauthTokenUrl: "",
        oauthAuthUrl: "",
        oauthScopes: "",
        openIdUrl: "",
      },
    ];

    expect(buildSecuritySchemesComponent(schemes)).toEqual({
      BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    });

    expect(
      buildGlobalSecurityArray([{ scheme: "BearerAuth", scopes: [] }]),
    ).toEqual([{ BearerAuth: [] }]);
  });

  it("parses security from yaml and applies endpoint overrides", () => {
    const yaml = `
openapi: 3.0.3
info:
  title: Test
  version: 1.0.0
security:
  - BearerAuth: []
components:
  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
paths:
  /users:
    get:
      summary: List
      security:
        - BearerAuth: []
      responses:
        '200':
          description: OK
`;

    const form = parseSecurityFromOpenApiYaml(yaml);
    expect(form.schemes).toHaveLength(1);
    expect(form.schemes[0]?.name).toBe("BearerAuth");
    expect(form.globalRequirements).toEqual([
      { scheme: "BearerAuth", scopes: [] },
    ]);

    const paths = mergePathsWithSecurity(
      [{ method: "GET", path: "/users", action: "List", tag: "" }],
      {
        [endpointSecurityKey("GET", "/users")]: [
          { scheme: "ApiKey", scopes: ["read"] },
        ],
      },
    );

    const op = (paths["/users"] as Record<string, unknown>)["get"] as Record<
      string,
      unknown
    >;
    expect(op.security).toEqual([{ ApiKey: ["read"] }]);
  });

  it("parses swagger 2 securityDefinitions", () => {
    const yaml = `
swagger: "2.0"
info:
  title: Test
  version: 1.0.0
security:
  - BasicAuth: []
securityDefinitions:
  BasicAuth:
    type: basic
paths: {}
`;
    const form = parseSecurityFromOpenApiYaml(yaml);
    expect(form.schemes).toHaveLength(1);
    expect(form.schemes[0]).toMatchObject({ name: "BasicAuth", type: "http-basic" });
    expect(form.globalRequirements).toEqual([{ scheme: "BasicAuth", scopes: [] }]);
  });
});
