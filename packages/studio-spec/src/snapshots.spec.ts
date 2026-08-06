import { describe, expect, it } from "vitest";

import { createEmptyEndpointsDoc } from "./endpoints";
import { createEmptyOpenApiInfoForm } from "./info";
import {
  APIORA_NEEDS_EXTENSION_KEY,
  createEmptyOpenApiNeedsForm,
} from "./needs";
import {
  applyExportYamlToSpecState,
  buildProjectExportYaml,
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
});
