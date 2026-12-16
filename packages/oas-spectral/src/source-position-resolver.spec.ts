import { resolveRuleset } from "./resolve-ruleset";
import { lintOpenApiWithRulesetResult } from "./lint-openapi";
import { describe, expect, it, vi } from "vitest";
import * as yaml from "yaml";
import { Document, Spectral } from "@stoplight/spectral-core";
import { Yaml } from "@stoplight/spectral-parsers";
import {
  spectralPathToJsonPointer,
  attachYamlPositions,
  mapSpectralDiagnostics,
} from "@apiora/oas-diagnostics";
import { createSpectralSourceResolver } from "./source-position-resolver";

describe("public Spectral source positions", () => {
  it("uses the original document after resolution and traverses finite recursive refs", async () => {
    const source =
      'components:\n  schemas:\n    Node:\n      properties:\n        name: {type: string}\n        child: {$ref: "#/components/schemas/Node"}\n';
    const doc = new Document(source, Yaml);
    const spectral = new Spectral();
    spectral.setRuleset({ rules: {} });
    await spectral.run(doc);
    const locate = createSpectralSourceResolver(doc, source);
    expect(
      locate(
        "#/components/schemas/Node/properties/child/properties/child/properties/name",
      ),
    ).toBe(4);
    expect(locate("#/components/schemas/Node/properties/name/missing")).toBe(4);
    expect(locate("#/missing")).toBeNull();
  });

  it.each(["%", "%2F", "%20", "a/b~c%2F"])(
    "keeps literal internal percent escapes: %s",
    (key) => {
      const source = `paths:\n  ${JSON.stringify("/" + key)}:\n    get: {}\n`;
      const doc = new Document(source, Yaml);
      expect(
        createSpectralSourceResolver(
          doc,
          source,
        )(spectralPathToJsonPointer(["paths", "/" + key, "get"])),
      ).toBe(2);
    },
  );

  it("uses URI decoding only for actual local ref targets", () => {
    const source = '"a b": {name: {type: string}}\nschema: {$ref: "#/a%20b"}\n';
    expect(
      createSpectralSourceResolver(
        new Document(source, Yaml),
        source,
      )("#/schema/name"),
    ).toBe(0);
  });

  it("builds a native fallback at most once for alias descendants", () => {
    const source =
      "source: &source\n  properties:\n    name: {type: string}\nalias: *source\n";
    const doc = new Document(source, Yaml);
    const parser = vi.spyOn(yaml.Parser.prototype, "parse");
    const locate = createSpectralSourceResolver(doc, source);
    expect(locate("#/alias/properties/name")).toBe(2);
    expect(locate("#/alias/properties/missing")).toBe(1);
    expect(parser).toHaveBeenCalledTimes(1);
    parser.mockRestore();
  });

  it("does not reparse ordinary sparse fallback diagnostics", () => {
    const source = "info:\n  title: Demo\n";
    const doc = new Document(source, Yaml);
    const parser = vi.spyOn(yaml.Parser.prototype, "parse");
    const diagnostics = attachYamlPositions(
      [
        {
          code: "missing",
          severity: "error",
          message: "Missing version",
          path: "#/info/version",
        },
      ],
      source,
      createSpectralSourceResolver(doc, source),
    );
    expect(diagnostics[0]?.line).toBe(1);
    expect(parser).not.toHaveBeenCalled();
    parser.mockRestore();
  });
});

it("keeps worker diagnostics byte-equivalent to the original string-based Spectral call", async () => {
  const source =
    'openapi: 3.1.0\ninfo: {title: Percent API, version: 1.0.0}\npaths:\n  /100%2F:\n    get: {responses: {"200": {description: OK}}}\n';
  const ruleset = await resolveRuleset({ kind: "builtin", id: "oas-default" });
  const old = new Spectral();
  old.setRuleset(ruleset);
  const expected = mapSpectralDiagnostics(await old.run(source));
  const actual = await lintOpenApiWithRulesetResult(source, ruleset, {
    attachPositions: false,
  });
  expect(actual.diagnostics).toEqual(expected);
});

it("locates array parents and keeps the ref parent when a local target is missing", () => {
  const source =
    'items:\n  - name: First\n  - name: Second\nschema: {$ref: "#/missing"}\n';
  const locate = createSpectralSourceResolver(
    new Document(source, Yaml),
    source,
  );
  expect(locate("#/items/1/name/missing")).toBe(2);
  expect(locate("#/schema/properties/name")).toBe(3);
});

it("terminates refs whose expansion grows without consuming the original path", () => {
  const source = 'A: {$ref: "#/A/missing"}\n';
  expect(
    createSpectralSourceResolver(
      new Document(source, Yaml),
      source,
    )("#/A/name"),
  ).toBe(0);
});
