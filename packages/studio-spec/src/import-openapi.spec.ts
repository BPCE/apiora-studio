import { describe, expect, it } from "vitest";

import {
  isOpenApiImportFileName,
  normalizeOpenApiImportToYaml,
  resolveImportedOpenApiProjectTitle,
} from "./import-openapi";

describe("import-openapi", () => {
  it("accepts yaml yml and json file names", () => {
    expect(isOpenApiImportFileName("petstore.yaml")).toBe(true);
    expect(isOpenApiImportFileName("petstore.yml")).toBe(true);
    expect(isOpenApiImportFileName("petstore.json")).toBe(true);
    expect(isOpenApiImportFileName("notes.txt")).toBe(false);
  });

  it("normalizes JSON OpenAPI to YAML", () => {
    const json = JSON.stringify({
      openapi: "3.0.3",
      info: { title: "From JSON", version: "1.0.0" },
      paths: {},
    });
    const result = normalizeOpenApiImportToYaml(json);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.yaml).toContain("openapi:");
    expect(result.yaml).toContain("title: From JSON");
    expect(result.yaml).toContain("paths:");
  });

  it("preserves YAML source formatting (no parse/dump rewrite)", () => {
    const yaml = `openapi: 3.0.0
info:
  description: >-
    This is a sample server Petstore server. For this sample, you can use the api key
    \`special-key\` to test the authorization filters.
  title: OpenAPI Petstore
  version: 1.0.0
servers:
  - url: 'http://petstore.swagger.io/v2'
paths: {}
`;
    const result = normalizeOpenApiImportToYaml(yaml);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.yaml).toBe(yaml);
    expect(result.yaml).toContain("description: >-");
    expect(result.yaml).toContain("url: 'http://petstore.swagger.io/v2'");
  });

  it("rejects empty and non-object roots", () => {
    expect(normalizeOpenApiImportToYaml("").ok).toBe(false);
    expect(normalizeOpenApiImportToYaml("- just a list").ok).toBe(false);
  });

  it("resolves project title from info then file name", () => {
    const yaml = `openapi: 3.0.3
info:
  title: Petstore
  version: 1.0.0
paths: {}
`;
    expect(resolveImportedOpenApiProjectTitle(yaml, "ignored.yaml")).toBe("Petstore");
    expect(resolveImportedOpenApiProjectTitle("openapi: 3.0.3\ninfo: {}\npaths: {}\n", "demo.yml")).toBe(
      "demo",
    );
  });
});
