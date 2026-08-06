import { beforeAll, describe, expect, it } from "vitest";

import { getDefaultRulesetRef } from "./constants";
import { getDefaultRulesetOverlayPath } from "./default-ruleset-overlay";
import { resolveDefaultRulesetRef } from "./resolve-default-ruleset-ref";
import { lintOpenApiContent } from "./lint-openapi";
import { resolveRuleset } from "./resolve-ruleset";
import { rulesetRefKey } from "./ruleset-ref-key";

const exampleRulesetPath = () => getDefaultRulesetOverlayPath();

describe("resolveRuleset", () => {
  it("resolves the default Apiora ruleset", async () => {
    const ruleset = await resolveRuleset(getDefaultRulesetRef());
    expect(ruleset).toBeDefined();
  });

  it("resolves a YAML ruleset file from disk", async () => {
    const ruleset = await resolveRuleset({
      kind: "file",
      path: exampleRulesetPath(),
    });
    expect(ruleset).toBeDefined();
  });
});

describe("resolveDefaultRulesetRef", () => {
  it("falls back to the Apiora default ruleset when no path is provided", () => {
    const defaultRef = getDefaultRulesetRef();
    expect(resolveDefaultRulesetRef()).toEqual(defaultRef);
    expect(resolveDefaultRulesetRef("   ")).toEqual(defaultRef);
  });

  it("returns a file ref when a path is provided", () => {
    expect(resolveDefaultRulesetRef("/tmp/custom.yaml")).toEqual({
      kind: "file",
      path: "/tmp/custom.yaml",
    });
  });
});

describe("rulesetRefKey", () => {
  it("builds stable cache keys", () => {
    const defaultRef = getDefaultRulesetRef();
    expect(rulesetRefKey(defaultRef)).toBe(`file:${exampleRulesetPath()}`);
    expect(rulesetRefKey({ kind: "builtin", id: "oas-default" })).toBe(
      "builtin:oas-default",
    );
    expect(rulesetRefKey({ kind: "file", path: "/tmp/a.yaml" })).toBe(
      "file:/tmp/a.yaml",
    );
  });
});

describe("lintOpenApiContent with default rules", () => {
  it("reports missing info.title when title is empty", async () => {
    const yaml = `openapi: 3.0.3
info:
  title: ''
  version: 1.0.0
paths: {}
servers:
  - url: https://api.example.com/v1
`;

    const diagnostics = await lintOpenApiContent(yaml);
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "info-name-defined" &&
          diagnostic.severity === "error",
      ),
    ).toBe(true);
  });
});

describe("lintOpenApiContent with Apiora needs rules", () => {
  const baseSpec = `openapi: 3.0.3
info:
  title: Sample API
  version: 1.0.0
paths: {}
servers:
  - url: https://api.example.com/v1
`;

  it("reports missing whos, what, and complete what row when x-apiora-needs is absent", async () => {
    const diagnostics = await lintOpenApiContent(baseSpec);

    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "apiora-needs-whos-required" &&
          diagnostic.severity === "info",
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "apiora-needs-what-required" &&
          diagnostic.severity === "info",
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "apiora-needs-complete-row-required" &&
          diagnostic.severity === "info",
      ),
    ).toBe(true);
  });

  it("reports missing whos when extension exists but whos is empty", async () => {
    const yaml = `${baseSpec}x-apiora-needs:
  apioraNeedsVersion: 1
  whos: ''
  whats:
    - what: ''
      rows:
        - how: step
          inputs: source
          outputs: usage
          goal: goal
`;

    const diagnostics = await lintOpenApiContent(yaml);
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "apiora-needs-whos-required" &&
          diagnostic.path === "#/x-apiora-needs/whos",
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "apiora-needs-complete-row-required",
      ),
    ).toBe(false);
  });

  it("reports missing what when whos is set but what description is empty", async () => {
    const yaml = `${baseSpec}x-apiora-needs:
  apioraNeedsVersion: 1
  whos: End users
  whats:
    - what: ''
      rows:
        - how: ''
          inputs: ''
          outputs: ''
          goal: ''
`;

    const diagnostics = await lintOpenApiContent(yaml);
    const whatDiagnostic = diagnostics.find(
      (diagnostic) => diagnostic.code === "apiora-needs-what-required",
    );
    expect(whatDiagnostic).toBeDefined();
    expect(whatDiagnostic?.severity).toBe("info");
    expect(whatDiagnostic?.path).toMatch(/x-apiora-needs\/whats/);
    expect(
      diagnostics.some(
        (diagnostic) => diagnostic.code === "apiora-needs-complete-row-required",
      ),
    ).toBe(true);
    expect(
      diagnostics.some(
        (diagnostic) => diagnostic.code === "apiora-needs-whos-required",
      ),
    ).toBe(false);
  });

  it("reports incomplete what row when whos is set but no row has all four columns", async () => {
    const yaml = `${baseSpec}x-apiora-needs:
  apioraNeedsVersion: 1
  whos: End users
  whats:
    - what: ''
      rows:
        - how: step
          inputs: ''
          outputs: usage
          goal: goal
`;

    const diagnostics = await lintOpenApiContent(yaml);
    const completeRowDiagnostic = diagnostics.find(
      (diagnostic) => diagnostic.code === "apiora-needs-complete-row-required",
    );
    expect(completeRowDiagnostic).toBeDefined();
    expect(completeRowDiagnostic?.severity).toBe("info");
    expect(completeRowDiagnostic?.path).toMatch(/x-apiora-needs\/whats/);
    expect(
      diagnostics.some(
        (diagnostic) => diagnostic.code === "apiora-needs-whos-required",
      ),
    ).toBe(false);
  });

  it("passes when whos, what, and at least one complete what row are provided", async () => {
    const yaml = `${baseSpec}x-apiora-needs:
  apioraNeedsVersion: 1
  whos: End users
  whats:
    - what: Let ESG teams read validated risk analyses
      rows:
        - how: step
          inputs: source
          outputs: usage
          goal: goal
`;

    const diagnostics = await lintOpenApiContent(yaml);
    expect(
      diagnostics.some((diagnostic) =>
        diagnostic.code.startsWith("apiora-needs-"),
      ),
    ).toBe(false);
  });

  it('reports invalid started what when a second block is partially filled', async () => {
    const yaml = `${baseSpec}x-apiora-needs:
  apioraNeedsVersion: 1
  whos: End users
  whats:
    - what: First complete need
      rows:
        - how: step
          inputs: source
          outputs: usage
          goal: goal
    - what: ''
      rows:
        - how: partial
          inputs: ''
          outputs: ''
          goal: ''
`;

    const diagnostics = await lintOpenApiContent(yaml);
    const itemDiagnostic = diagnostics.find(
      (diagnostic) => diagnostic.code === 'apiora-needs-whats-item-valid',
    );
    expect(itemDiagnostic).toBeDefined();
    expect(itemDiagnostic?.severity).toBe('info');
    expect(itemDiagnostic?.path).toMatch(/x-apiora-needs\/whats\/1/);
    expect(
      diagnostics.some(
        (diagnostic) => diagnostic.code === 'apiora-needs-what-required',
      ),
    ).toBe(false);
    expect(
      diagnostics.some(
        (diagnostic) => diagnostic.code === 'apiora-needs-complete-row-required',
      ),
    ).toBe(false);
  });

  it('allows an extra empty what block when the first block is complete', async () => {
    const yaml = `${baseSpec}x-apiora-needs:
  apioraNeedsVersion: 1
  whos: End users
  whats:
    - what: First complete need
      rows:
        - how: step
          inputs: source
          outputs: usage
          goal: goal
    - what: ''
      rows:
        - how: ''
          inputs: ''
          outputs: ''
          goal: ''
`;

    const diagnostics = await lintOpenApiContent(yaml);
    expect(
      diagnostics.some((diagnostic) =>
        diagnostic.code.startsWith('apiora-needs-'),
      ),
    ).toBe(false);
  });
});
