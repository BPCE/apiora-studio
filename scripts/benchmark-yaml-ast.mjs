// Offline, deterministic package benchmarks. Run with node --expose-gc.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, platform, release, totalmem, tmpdir } from "node:os";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(`${root}/apps/frontend/package.json`);
const { build } = createRequire(require.resolve("@angular/build/package.json"))(
  "esbuild",
);
const yaml = require("yaml");
const directory = mkdtempSync(`${tmpdir()}/apiora-yaml-ast-`);
const baseline = process.env.YAML_BENCHMARK_BASE ?? "526f5f3";
const samples = Number(process.env.YAML_BENCHMARK_SAMPLES ?? 7);
const warmups = 2;
const output = process.env.YAML_BENCHMARK_OUTPUT;
const report = {
  baseline,
  samples,
  warmups,
  runtime: process.version,
  versions: {
    yaml: require("yaml/package.json").version,
    jsYaml: require("js-yaml/package.json").version,
  },
  hardware: {
    cpu: cpus()[0]?.model,
    cores: cpus().length,
    ram: totalmem(),
    os: `${platform()} ${release()}`,
  },
  gc: Boolean(global.gc),
  matrixSkipped: Boolean(process.env.YAML_BENCHMARK_SKIP_MATRIX),
  results: [],
};
const percentile = (values, fraction) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * fraction) - 1];
const counters = [
  "parses",
  "loads",
  "clones",
  "conversions",
  "serializations",
  "inspections",
  "graphTraversals",
  "referenceTraversals",
];
try {
  const implementations = [];
  for (const historical of [true, false]) {
    const label = historical ? "before" : "after";
    const outfile = `${directory}/${label}.cjs`;
    let browserBuild = false;
    const yamlRuntime = () =>
      browserBuild
        ? resolve(require.resolve("yaml/package.json"), "../browser/index.js")
        : require.resolve("yaml");
    const buildOptions = {
      stdin: {
        contents: `export {checkOpenApi} from './packages/oas-parser/src/check-openapi';
export {attachYamlPositions} from './packages/oas-diagnostics/src/attach-positions';
export {ModelingYamlDocument} from './packages/studio-spec/src/modeling-yaml-document';
export {mutateModelingYaml} from './packages/studio-spec/src/modeling-yaml-edit';
export {reorderModelingYaml} from './packages/studio-spec/src/modeling-yaml-order';
export {loadSpecSnapshotsFromYaml} from './packages/studio-spec/src/snapshots';
export {inspectModelingYaml} from './packages/studio-spec/src/modeling-yaml-safety';`,
        resolveDir: root,
        loader: "ts",
      },
      bundle: true,
      platform: "node",
      format: "cjs",
      outfile,
      plugins: [
        {
          name: "local-source-and-counters",
          setup(plugin) {
            plugin.onResolve(
              { filter: /^@apiora\/(oas-parser|oas-diagnostics|studio-spec)$/ },
              (args) => ({
                path: `${root}/packages/${args.path.split("/")[1]}/src/index.ts`,
              }),
            );
            plugin.onResolve({ filter: /^yaml$/ }, () => ({
              path: "yaml-counted",
              namespace: label,
            }));
            plugin.onLoad(
              { filter: /^yaml-counted$/, namespace: label },
              () => ({
                contents: `export * from ${JSON.stringify(yamlRuntime())};
import {parseDocument as originalDocument,parse as originalParse,Document,Parser} from ${JSON.stringify(yamlRuntime())};
globalThis.__yamlInstrumented ??= new WeakSet();
if (!globalThis.__yamlInstrumented.has(Document)) {
globalThis.__yamlInstrumented.add(Document);
const originalParser=Parser.prototype.parse;
Parser.prototype.parse=function(...args){globalThis.__yamlCounters.parses++;return originalParser.apply(this,args);};
for(const [method,key] of [['clone','clones'],['toJS','conversions'],['toString','serializations']]){
const original=Document.prototype[method]; Document.prototype[method]=function(...args){globalThis.__yamlCounters[key]++;return original.apply(this,args);};
}
}
export const parseDocument=originalDocument; export const parse=originalParse;`,
                loader: "js",
                resolveDir: root,
              }),
            );
            plugin.onResolve({ filter: /^js-yaml$/ }, () => ({
              path: "js-yaml-counted",
              namespace: label,
            }));
            plugin.onLoad(
              { filter: /^js-yaml-counted$/, namespace: label },
              () => ({
                contents: `export * from ${JSON.stringify(require.resolve("js-yaml"))}; import {load as original} from ${JSON.stringify(require.resolve("js-yaml"))};export function load(...args){globalThis.__yamlCounters.loads++; return original(...args);}`,
                loader: "js",
                resolveDir: root,
              }),
            );
            plugin.onLoad(
              { filter: /packages\/.*\/src\/.*\.ts$/ },
              async (args) => {
                let contents = historical
                  ? execFileSync(
                      "git",
                      [
                        "show",
                        `${baseline}:${args.path.slice(root.length + 1)}`,
                      ],
                      { cwd: root, encoding: "utf8" },
                    )
                  : readFileSync(args.path, "utf8");
                for (const [name, key] of [
                  ["inspectModelingYaml", "inspections"],
                  ["inspectModelingGraph", "graphTraversals"],
                  ["modelingSchemaReferencePaths", "referenceTraversals"],
                ]) {
                  if (contents.includes(`export function ${name}(`)) {
                    contents = contents.replace(
                      `export function ${name}(`,
                      `function original${name}(`,
                    );
                    contents += `\nexport function ${name}(...args: Parameters<typeof original${name}>) {globalThis.__yamlCounters.${key}++;return original${name}(...args);}`;
                  }
                }
                return { contents, loader: "ts" };
              },
            );
          },
        },
      ],
    };
    await build(buildOptions);
    if (process.env.YAML_BENCHMARK_BROWSER) {
      browserBuild = true;
      await build({
        ...buildOptions,
        platform: "browser",
        format: "iife",
        globalName: "apioraYamlBenchmark",
        outfile: `${directory}/${label}.browser.js`,
      });
    }
    implementations.push([label, require(outfile)]);
  }
  for (const lines of process.env.YAML_BENCHMARK_SKIP_MATRIX
    ? []
    : [1000, 3000, 10000, 20000, 50000]) {
    const count = Math.floor((lines - 7) / 5);
    const source = sourceForLines(lines);
    assert.equal(source.split("\n").length, lines);
    const document = yaml.parse(source);
    const diagnostics = Array.from({ length: 1000 }, (_, i) => ({
      severity: "error",
      code: "benchmark",
      message: "Missing format",
      path: `#/components/schemas/Model${Math.floor((i * (count - 1)) / 999)}/properties/name`,
      line: 1,
      column: 1,
    }));
    for (const [label, api] of implementations) {
      globalThis.__yamlCounters = Object.fromEntries(
        counters.map((key) => [key, 0]),
      );
      const snapshot = api.ModelingYamlDocument.parse(source);
      const candidate = structuredClone(document);
      candidate.components.schemas.Model0.properties.name.description =
        "Updated";
      const renamed = structuredClone(document);
      renamed.components.schemas.Renamed = renamed.components.schemas.Model0;
      delete renamed.components.schemas.Model0;
      const ast = snapshot.fork();
      const validationAst = snapshot.fork();
      const rootPath = ["components", "schemas"];
      const operations = {
        hydration: () => api.loadSpecSnapshotsFromYaml(source),
        open: () => api.ModelingYamlDocument.parse(source),
        syntax: () => api.checkOpenApi(source, { level: "syntax" }),
        structural: () => api.checkOpenApi(source),
        diagnostics: () => api.attachYamlPositions(diagnostics, source),
        clone: () => ast.clone(),
        proposalClone: () => structuredClone(document),
        toJS: () => ast.toJS(),
        comparison: () =>
          JSON.stringify(document) === JSON.stringify(candidate),
        inspection: () => api.inspectModelingYaml(source, ast),
        invariants: () =>
          api.ModelingYamlDocument.fromMutation(source, validationAst),
        targetedMutation: () =>
          ast.setIn(
            [...rootPath, "Model0", "properties", "name", "description"],
            "Updated",
          ),
        serialization: () =>
          ast.toString({ lineWidth: 0, verifyAliasOrder: true }),
        warmEdit: () => {
          const result = api.mutateModelingYaml(
            { exportYaml: source, persistedYaml: source },
            structuredClone(candidate),
            "",
            { kind: "model" },
            undefined,
            snapshot,
          );
          assert(result);
          assert.deepEqual(result.doc, candidate);
          return result;
        },
        successiveEdits: () => {
          let entry = { exportYaml: source, persistedYaml: source };
          let current = snapshot;
          for (let index = 0; index < 3; index++) {
            const proposal = structuredClone(candidate);
            proposal.components.schemas.Model0.properties.name.description = `Edit ${index}`;
            const result = api.mutateModelingYaml(
              entry,
              proposal,
              "",
              { kind: "model" },
              undefined,
              current,
            );
            assert(result);
            assert.deepEqual(result.doc, proposal);
            entry = result;
            current = result.yamlDocument;
          }
        },
        rename: () => {
          const result = api.mutateModelingYaml(
            { exportYaml: source, persistedYaml: source },
            structuredClone(renamed),
            "",
            { kind: "model", rename: { from: "Model0", to: "Renamed" } },
            undefined,
            snapshot,
          );
          assert(result);
          assert.match(result.exportYaml, /#\/components\/schemas\/Renamed/);
          return result;
        },
        reorder: () => {
          const result = api.reorderModelingYaml(
            source,
            rootPath,
            "Model0",
            `Model${count - 1}`,
            [],
            snapshot,
          );
          assert(result);
          return result;
        },
      };
      for (const [operation, run] of Object.entries(operations)) {
        if (
          process.env.YAML_BENCHMARK_OPERATIONS &&
          !process.env.YAML_BENCHMARK_OPERATIONS.split(",").includes(operation)
        )
          continue;
        const rows = [];
        for (let index = 0; index < samples + warmups; index++) {
          global.gc?.();
          globalThis.__yamlCounters = Object.fromEntries(
            counters.map((key) => [key, 0]),
          );
          const memory = process.memoryUsage();
          const cpu = process.cpuUsage();
          const start = performance.now();
          run();
          const ms = performance.now() - start;
          const used = process.cpuUsage(cpu);
          const end = process.memoryUsage();
          if (index >= warmups)
            rows.push({
              ms,
              cpuMs: (used.user + used.system) / 1000,
              heapDelta: end.heapUsed - memory.heapUsed,
              rssDelta: end.rss - memory.rss,
              rssBytes: end.rss,
              ...globalThis.__yamlCounters,
            });
        }
        const result = {
          label,
          lines,
          operation,
          sha256: createHash("sha256").update(source).digest("hex"),
          medianMs: percentile(
            rows.map((r) => r.ms),
            0.5,
          ),
          p95Ms: percentile(
            rows.map((r) => r.ms),
            0.95,
          ),
          medianCpuMs: percentile(
            rows.map((r) => r.cpuMs),
            0.5,
          ),
          medianHeapDelta: percentile(
            rows.map((r) => r.heapDelta),
            0.5,
          ),
          medianRssDelta: percentile(
            rows.map((r) => r.rssDelta),
            0.5,
          ),
          maxRss: Math.max(...rows.map((row) => row.rssBytes)),
          samplesMs: rows.map((row) => row.ms),
          counts: Object.fromEntries(
            counters.map((key) => [
              key,
              percentile(
                rows.map((r) => r[key]),
                0.5,
              ),
            ]),
          ),
        };
        report.results.push(result);
        console.log(JSON.stringify(result));
      }
    }
  }
  // Alias and invalid-input scenarios are separate from synthetic size scaling.
  for (const [label, api] of implementations) {
    globalThis.__yamlCounters = Object.fromEntries(
      counters.map((key) => [key, 0]),
    );
    const alias =
      "openapi: 3.1.0\ninfo: {title: Aliases, version: 1.0.0}\npaths: {}\ncomponents:\n  schemas:\n    Shared: &shared {type: string}\n    Alias: *shared\n    Editable: {type: object}\n";
    const candidate = yaml.parse(alias);
    candidate.components.schemas.Editable.description = "Safe neighbor";
    assert(
      api.mutateModelingYaml(
        { exportYaml: alias, persistedYaml: alias },
        candidate,
        "",
        { kind: "model" },
      ),
    );
    for (const invalid of [
      "info: {title: [unclosed}",
      alias + "---\nsecond: document",
      "cyclic: &cycle {child: *cycle}",
    ]) {
      assert.throws(() => api.ModelingYamlDocument.parse(invalid));
      api.attachYamlPositions(diagnosticsForInvalid(), invalid);
    }
    report.results.push({
      label,
      scenario: "alias-neighbor-and-invalid",
      passed: true,
    });
  }
  report.edgeResults = [];
  for (const lines of [1000, 10000, 50000]) {
    const validSource = sourceForLines(lines);
    const source = validSource + "incomplete: [unclosed";
    const diagnostics = Array.from({ length: 1000 }, (_, index) => ({
      severity: "error",
      code: "benchmark",
      message: "Partial source",
      path: `#/components/schemas/Model${Math.floor((index * (Math.floor((lines - 7) / 5) - 1)) / 999)}/properties/name`,
      line: 1,
    }));
    for (const [label, api] of implementations) {
      for (const [operation, run] of Object.entries({
        incompleteSyntax: () => {
          const result = api.checkOpenApi(source);
          assert.equal(result.ok, false);
        },
        incompletePositions: () => {
          const result = api.attachYamlPositions(diagnostics, source);
          assert.equal(result.length, diagnostics.length);
        },
        sparsePositions: () => {
          const result = api.attachYamlPositions(
            [diagnostics[Math.floor(diagnostics.length / 2)]],
            validSource,
          );
          assert.equal(result.length, 1);
        },
      })) {
        if (
          process.env.YAML_BENCHMARK_EDGE_OPERATIONS &&
          !process.env.YAML_BENCHMARK_EDGE_OPERATIONS.split(",").includes(
            operation,
          )
        )
          continue;
        const measuredSource =
          operation === "sparsePositions" ? validSource : source;
        const durations = [];
        for (let iteration = 0; iteration < samples + warmups; iteration++) {
          global.gc?.();
          globalThis.__yamlCounters = Object.fromEntries(
            counters.map((key) => [key, 0]),
          );
          const start = performance.now();
          run();
          const ms = performance.now() - start;
          if (iteration >= warmups) durations.push(ms);
        }
        const row = {
          label,
          lines: measuredSource.split("\n").length,
          operation,
          sha256: createHash("sha256").update(measuredSource).digest("hex"),
          medianMs: percentile(durations, 0.5),
          p95Ms: percentile(durations, 0.95),
          samplesMs: durations,
        };
        report.edgeResults.push(row);
        console.log(JSON.stringify({ edge: row }));
      }
    }
  }
  if (process.env.YAML_BENCHMARK_BROWSER) {
    const { chromium } = require("@playwright/test");
    const browser = await chromium.launch({
      proxy: { server: "http://127.0.0.1:9" },
    });
    try {
      const context = await browser.newContext({ offline: true });
      const page = await context.newPage();
      report.browser = {
        version: browser.version(),
        offline: true,
        results: [],
      };
      for (const lines of [1000, 3000, 10000, 20000, 50000]) {
        for (const [label] of implementations) {
          const result = await page.evaluate(
            async ({ code, source, samples, warmups, counterKeys }) => {
              globalThis.__yamlCounters = Object.fromEntries(
                counterKeys.map((key) => [key, 0]),
              );
              // Execute the self-contained instrumented bundle in an offline blank page.
              const api = new Function(code + ";return apioraYamlBenchmark;")();
              const observations = {};
              const snapshot = api.ModelingYamlDocument.parse(source);
              const candidate = api.checkOpenApi(source, {
                level: "syntax",
              }).document;
              candidate.components.schemas.Model0.properties.name.description =
                "Updated";
              for (const operation of ["syntax", "warmEdit"]) {
                const durations = [];
                const timerDelays = [];
                for (
                  let iteration = 0;
                  iteration < samples + warmups;
                  iteration++
                ) {
                  await new Promise((resolve) => setTimeout(resolve, 0));
                  const start = performance.now();
                  const pendingTimer = new Promise((resolve) =>
                    setTimeout(() => resolve(performance.now() - start), 0),
                  );
                  const value =
                    operation === "syntax"
                      ? api.checkOpenApi(source, { level: "syntax" })
                      : api.mutateModelingYaml(
                          { exportYaml: source, persistedYaml: source },
                          candidate,
                          "",
                          { kind: "model" },
                          undefined,
                          snapshot,
                        );
                  if (!value)
                    throw new Error("Browser benchmark operation failed");
                  const duration = performance.now() - start;
                  const delay = await pendingTimer;
                  if (iteration >= warmups) {
                    durations.push(duration);
                    timerDelays.push(delay);
                  }
                }
                observations[operation] = { durations, timerDelays };
              }
              return observations;
            },
            {
              code: readFileSync(`${directory}/${label}.browser.js`, "utf8"),
              source: sourceForLines(lines),
              samples,
              warmups,
              counterKeys: counters,
            },
          );
          for (const [operation, observations] of Object.entries(result)) {
            const row = {
              label,
              lines,
              operation,
              medianMs: percentile(observations.durations, 0.5),
              p95Ms: percentile(observations.durations, 0.95),
              medianTimerDelayMs: percentile(observations.timerDelays, 0.5),
              ...observations,
            };
            report.browser.results.push(row);
            console.log(JSON.stringify({ browser: row }));
          }
        }
      }
    } finally {
      await browser.close();
    }
  }
  if (output) writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
} finally {
  rmSync(directory, { recursive: true, force: true });
}
function diagnosticsForInvalid() {
  return [
    {
      severity: "error",
      code: "benchmark",
      message: "Partial input",
      path: "#/info/title",
      line: 1,
    },
  ];
}

function sourceForLines(lines) {
  const header = [
    "openapi: 3.1.0",
    "info: { title: Benchmark API, version: 1.0.0 }",
    "paths: {}",
    "components:",
    "  schemas:",
  ];
  const count = Math.floor((lines - 7) / 5);
  const source = [
    ...header,
    ...Array.from(
      { length: count },
      (_, i) =>
        `    Model${i}:\n      type: object\n      properties:\n        name: { type: string }\n        owner: { $ref: '#/components/schemas/Model0' }`,
    ),
    ...Array.from(
      { length: lines - header.length - count * 5 - 1 },
      () => "# Padding",
    ),
    "",
  ].join("\n");
  return source;
}
