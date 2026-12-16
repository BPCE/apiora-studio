// Reproducible local measurements; no application, linter or worker configuration is changed.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

const root = resolve(import.meta.dirname, "..");
const frontend = createRequire(`${root}/apps/frontend/package.json`);
const buildTools = createRequire(
  frontend.resolve("@angular/build/package.json"),
);
const { build } = buildTools("esbuild");
const { parse, stringify } = frontend("yaml");
const { tryParseModelFromSchema, buildSchemaFromModel } =
  await import("../packages/studio-spec/dist/index.js");
const directory = mkdtempSync(`${tmpdir()}/modeling-integrity-benchmark-`);
const baselineCommit = process.env.MODELING_BENCHMARK_BASE ?? "6eeca3c";
const PROJECT_ID = randomUUID();
const samples = 10;
const warmups = 2;
try {
  const utils = `${root}/apps/frontend/src/app/features/projects/utils`;
  await build({
    stdin: {
      contents: `export { commitModelingEdit } from '../pages/project-modeling/project-modeling-edit.util'; export { reorderModelingYaml } from './modeling-yaml-order';`,
      resolveDir: utils,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile: `${directory}/current.cjs`,
  });
  await build({
    stdin: {
      contents: `export { reorderModelingYaml } from './modeling-yaml-order'; export { applyFormExport } from './project-spec-session.write'; export { tryParseModelFromSchema, buildSchemaFromModel } from '@apiora/studio-spec';`,
      resolveDir: utils,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile: `${directory}/baseline.cjs`,
    plugins: [
      {
        name: "published-baseline",
        setup(plugin) {
          plugin.onResolve({ filter: /^@apiora\/studio-spec$/ }, () => ({
            path: `${root}/packages/studio-spec/src/index.ts`,
          }));
          plugin.onLoad({ filter: /\.ts$/ }, (args) => {
            if (
              !args.path.startsWith(`${root}/apps/frontend/src/`) &&
              !args.path.startsWith(`${root}/packages/studio-spec/src/`)
            )
              return;
            const relative = args.path.slice(root.length + 1);
            return {
              contents: execFileSync(
                "git",
                ["show", `${baselineCommit}:${relative}`],
                { cwd: root, encoding: "utf8" },
              ),
              loader: "ts",
            };
          });
        },
      },
    ],
  });
  const current = frontend(`${directory}/current.cjs`);
  const previous = frontend(`${directory}/baseline.cjs`);
  for (const target of [1000, 3000, 10000, 20000]) {
    const count = Math.ceil((target - 9) / 3);
    const source = [
      "openapi: 3.1.0",
      "info: { title: Benchmark API, version: 1.0.0 }",
      "paths: {}",
      "components:",
      "  schemas:",
      "    Benchmark:",
      "      type: object",
      "      properties:",
      ...Array.from(
        { length: count },
        (_, index) =>
          `        field${index}:\n          type: string\n          description: Field ${index}`,
      ),
      "",
    ].join("\n");
    const doc = parse(source);
    const data = [];
    for (let index = 0; index < samples + warmups; index += 1) {
      let start = performance.now();
      assert(
        previous.reorderModelingYaml(
          source,
          ["components", "schemas", "Benchmark", "properties"],
          `field${count - 1}`,
          "field0",
        ),
      );
      const beforeDropMs = performance.now() - start;
      start = performance.now();
      assert(
        current.reorderModelingYaml(
          source,
          ["components", "schemas", "Benchmark", "properties"],
          `field${count - 1}`,
          "field0",
        ),
      );
      const afterDropMs = performance.now() - start;
      start = performance.now();
      const model = tryParseModelFromSchema(
        "Benchmark",
        doc.components.schemas.Benchmark,
      );
      assert(model?.fields[0]);
      const projectionMs = performance.now() - start;
      model.fields[0].description = "Changed property";
      start = performance.now();
      const proposed = {
        ...doc,
        components: { schemas: { Benchmark: buildSchemaFromModel(model) } },
      };
      const candidate = stringify(proposed);
      let entry = {
        doc,
        exportYaml: source,
        persistedYaml: source,
        origin: "server",
        exportLocked: true,
      };
      let writes = 0;
      const session = {
        get: () => entry,
        set: (_, next) => {
          entry = next;
          writes += 1;
        },
      };
      assert(
        current.commitModelingEdit(session, PROJECT_ID, candidate, candidate, {
          kind: "model",
        }),
      );
      const editMs = performance.now() - start;
      assert.equal(writes, 1);
      assert.deepEqual(entry.doc, proposed);
      const oldModel = previous.tryParseModelFromSchema(
        "Benchmark",
        doc.components.schemas.Benchmark,
      );
      assert(oldModel?.fields[0]);
      oldModel.fields[0].description = "Changed property";
      start = performance.now();
      const oldCandidate = stringify({
        ...doc,
        components: {
          schemas: { Benchmark: previous.buildSchemaFromModel(oldModel) },
        },
      });
      let oldEntry = {
        doc,
        exportYaml: source,
        persistedYaml: source,
        origin: "server",
        exportLocked: true,
      };
      const oldSession = {
        get: () => oldEntry,
        set: (_, next) => {
          oldEntry = next;
        },
      };
      previous.applyFormExport(
        oldSession,
        PROJECT_ID,
        oldCandidate,
        oldCandidate,
        { schemasAuthority: true },
      );
      const beforeEditMs = performance.now() - start;
      assert.deepEqual(parse(oldEntry.exportYaml), proposed);
      if (index >= warmups)
        data.push({
          beforeDropMs,
          afterDropMs,
          projectionMs,
          editMs,
          beforeEditMs,
        });
    }
    const median = (key) =>
      Number(
        data
          .map((sample) => sample[key])
          .sort((a, b) => a - b)
          [Math.floor(samples / 2)].toFixed(2),
      );
    process.stdout.write(
      JSON.stringify({
        lines: source.split("\n").length,
        baselineCommit,
        samples,
        beforeDropMs: median("beforeDropMs"),
        afterDropMs: median("afterDropMs"),
        projectionMs: median("projectionMs"),
        editMs: median("editMs"),
        beforeEditMs: median("beforeEditMs"),
        sessionWrites: 1,
      }) + "\n",
    );
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
