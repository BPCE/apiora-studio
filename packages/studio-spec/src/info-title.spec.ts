import { describe, expect, it } from "vitest";

import { resolveOpenApiInfoTitle } from "./info-title";

describe("resolveOpenApiInfoTitle", () => {
  it("prefers project title when yaml title differs", () => {
    expect(resolveOpenApiInfoTitle("Payments API", "Old title")).toBe(
      "Payments API",
    );
  });

  it("returns yaml title when both match", () => {
    expect(resolveOpenApiInfoTitle("Payments API", "Payments API")).toBe(
      "Payments API",
    );
  });

  it("falls back when one side is empty", () => {
    expect(resolveOpenApiInfoTitle("", "From yaml")).toBe("From yaml");
    expect(resolveOpenApiInfoTitle("From db", "")).toBe("From db");
  });
});
