// Run with node --expose-gc; measurements never change application persistence or linting.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(`${root}/apps/frontend/package.json`);
const { build } = createRequire(require.resolve("@angular/build/package.json"))(
  "esbuild",
);
const { parse, stringify, parseDocument } = require("yaml");
const directory = mkdtempSync(`${tmpdir()}/modeling-architecture-`);
const baseline = process.env.MODELING_BENCHMARK_BASE ?? "c8eb766";
const utils = `${root}/apps/frontend/src/app/features/projects/utils`;
const PROJECT_ID = randomUUID();
const samples = Number(process.env.MODELING_BENCHMARK_SAMPLES ?? 5);
const median = (values) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
try {
  for (const historical of [true, false]) {
    await build({
      stdin: {
        contents:
          "export { commitModelingEdit } from '../pages/project-modeling/project-modeling-edit.util';" +
          (historical
            ? ""
            : "export { ModelingYamlDocument } from '@apiora/studio-spec';"),
        resolveDir: utils,
        loader: "ts",
      },
      bundle: true,
      platform: "node",
      format: "cjs",
      outfile: `${directory}/${historical ? "before" : "after"}.cjs`,
      plugins: [
        {
          name: "instrumented-yaml",
          setup(plugin) {
            plugin.onResolve({ filter: /^yaml$/ }, () => ({
              path: "yaml-counted",
              namespace: "counter",
            }));
            plugin.onLoad({ filter: /.*/, namespace: "counter" }, () => ({
              contents: `export * from ${JSON.stringify(require.resolve("yaml"))}; import {parseDocument as parse, Document} from ${JSON.stringify(require.resolve("yaml"))};
for (const [method,counter] of [['toJS','Conversions'],['clone','Clones'],['toString','Serializations']]) {
  const original = Document.prototype[method];
  Document.prototype[method] = function(...args) { globalThis['__modeling'+counter]++; return original.apply(this,args); };
}
export function parseDocument(...args) { globalThis.__modelingParseCount++; return parse(...args); }`,
              loader: "js",
              resolveDir: root,
            }));
            plugin.onResolve({ filter: /^js-yaml$/ }, () => ({
              path: "js-yaml-counted",
              namespace: "load-counter",
            }));
            plugin.onLoad({ filter: /.*/, namespace: "load-counter" }, () => ({
              contents: `export * from ${JSON.stringify(require.resolve("js-yaml"))}; import {load as original} from ${JSON.stringify(require.resolve("js-yaml"))}; export function load(...args) { globalThis.__modelingLoads++; return original(...args); }`,
              loader: "js",
              resolveDir: root,
            }));
            plugin.onResolve({ filter: /^@apiora\/studio-spec$/ }, () => ({
              path: `${root}/packages/studio-spec/src/index.ts`,
            }));
            if (historical)
              plugin.onLoad({ filter: /\.ts$/ }, (args) => {
                if (
                  !args.path.startsWith(`${root}/apps/frontend/src/`) &&
                  !args.path.startsWith(`${root}/packages/studio-spec/src/`)
                )
                  return;
                return {
                  contents: execFileSync(
                    "git",
                    ["show", `${baseline}:${args.path.slice(root.length + 1)}`],
                    { cwd: root, encoding: "utf8" },
                  ),
                  loader: "ts",
                };
              });
          },
        },
      ],
    });
  }
  const before = require(`${directory}/before.cjs`);
  const after = require(`${directory}/after.cjs`);
  for (const target of [1000, 3000, 10000, 20000, 50000]) {
    const count = Math.ceil((target - 8) / 3);
    const source = [
      "openapi: 3.1.0",
      "info: { title: Benchmark API, version: 1.0.0 }",
      "paths: {}",
      "components:",
      "  schemas:",
      "    Customer:",
      "      properties:",
      ...Array.from(
        { length: count },
        (_, i) =>
          `        field${i}:\n          type: string\n          description: Field ${i}`,
      ),
      "",
    ].join("\n");
    const doc = parse(source);
    const rows = [];
    for (let iteration = 0; iteration < samples + 1; iteration++) {
      const measurements = {};
      for (const [label, implementation] of [
        ["before", before],
        ["after", after],
      ]) {
        let entry = {
          doc,
          exportYaml: source,
          persistedYaml: source,
          origin: "server",
          exportLocked: true,
        };
        // Real session cache methods can be injected by the current bundle when available.
        const state = new Map();
        const session = {
          get: () => entry,
          set: (_, next) => {
            entry = next;
          },
          getModelingDocument: () => {
            if (!state.has(entry))
              state.set(
                entry,
                implementation.ModelingYamlDocument.parse(entry.persistedYaml),
              );
            return state.get(entry);
          },
          commitModelingDocument: (_, expected, next, document) => {
            if (entry !== expected) return false;
            entry = next;
            state.clear();
            state.set(entry, document);
            return true;
          },
        };
        let candidate = parse(source);
        candidate.components.schemas.Customer.properties.field0.description =
          "First edit";
        const first = stringify(candidate);
        globalThis.__modelingParseCount = 0;
        for (const counter of [
          "Conversions",
          "Clones",
          "Serializations",
          "Loads",
        ])
          globalThis["__modeling" + counter] = 0;
        global.gc?.();
        const memoryBefore = process.memoryUsage().heapUsed;
        let start = performance.now();
        assert(
          implementation.commitModelingEdit(
            session,
            PROJECT_ID,
            label === "after" ? candidate : first,
            label === "after" ? "" : first,
            { kind: "model" },
          ),
        );
        measurements[`${label}ColdMs`] = performance.now() - start;
        const coldParses = globalThis.__modelingParseCount;
        const coldCounters = Object.fromEntries(
          ["Conversions", "Clones", "Serializations", "Loads"].map((key) => [
            key,
            globalThis["__modeling" + key],
          ]),
        );
        candidate.components.schemas.Customer.properties.field0.description =
          "Second edit";
        const second = stringify(candidate);
        start = performance.now();
        assert(
          implementation.commitModelingEdit(
            session,
            PROJECT_ID,
            label === "after" ? candidate : second,
            label === "after" ? "" : second,
            { kind: "model" },
          ),
        );
        measurements[`${label}WarmMs`] = performance.now() - start;
        measurements[`${label}ColdParses`] = coldParses;
        measurements[`${label}WarmParses`] =
          globalThis.__modelingParseCount - coldParses;
        for (const key of Object.keys(coldCounters)) {
          measurements[`${label}Cold${key}`] = coldCounters[key];
          measurements[`${label}Warm${key}`] =
            globalThis["__modeling" + key] - coldCounters[key];
        }
        global.gc?.();
        measurements[`${label}RetainedHeapBytes`] =
          process.memoryUsage().heapUsed - memoryBefore;
        assert.deepEqual(entry.doc, candidate);
      }
      let start = performance.now();
      const ast = parseDocument(source);
      measurements.parseMs = performance.now() - start;
      start = performance.now();
      ast.setIn(
        [
          "components",
          "schemas",
          "Customer",
          "properties",
          "field0",
          "description",
        ],
        "Changed",
      );
      measurements.leafMutationMs = performance.now() - start;
      start = performance.now();
      ast.toString({ lineWidth: 0 });
      measurements.serializeMs = performance.now() - start;
      if (iteration) rows.push(measurements);
    }
    console.log(
      JSON.stringify({
        baseline,
        lines: source.split("\n").length,
        samples,
        ...Object.fromEntries(
          Object.keys(rows[0]).map((key) => [
            key,
            Number(median(rows.map((row) => row[key])).toFixed(3)),
          ]),
        ),
      }),
    );
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
