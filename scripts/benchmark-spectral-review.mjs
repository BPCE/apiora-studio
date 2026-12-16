// Offline paired measurements of complete Spectral runs and actual fallback batches.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, tmpdir } from "node:os";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { Socket } from "node:net";
const root = resolve(import.meta.dirname, "..");
const req = createRequire(`${root}/packages/oas-spectral/package.json`);
const front = createRequire(`${root}/apps/frontend/package.json`);
const { build } = createRequire(front.resolve("@angular/build/package.json"))(
  "esbuild",
);
const core = req("@stoplight/spectral-core");
const { Yaml } = req("@stoplight/spectral-parsers");
const yaml = req("yaml");
const baseline =
  process.env.SPECTRAL_REVIEW_BASE ??
  "24a24deb1ac5cc52f91941ad5e9965f926101dfa";
const samples = Number(process.env.SPECTRAL_REVIEW_SAMPLES ?? 3),
  warmups = 1;
const dir = mkdtempSync(`${tmpdir()}/apiora-spectral-review-`);
const report = {
  baseline,
  samples,
  warmups,
  node: process.version,
  cpu: cpus()[0]?.model,
  full: [],
  fallback: [],
};
Socket.prototype.connect = function () {
  throw Error("Network forbidden in Spectral review");
};
const parser = Yaml.parse;
Yaml.parse = function (...args) {
  globalThis.__spectralReview.spectralParses++;
  return parser.apply(this, args);
};
const parse = yaml.Parser.prototype.parse;
yaml.Parser.prototype.parse = function (...args) {
  globalThis.__spectralReview.nativeParses++;
  return parse.apply(this, args);
};
const reset = () =>
  (globalThis.__spectralReview = {
    spectralParses: 0,
    nativeParses: 0,
    resolvers: 0,
    enrichmentMs: 0,
    located: 0,
    total: 0,
    precise: 0,
    fallback: 0,
  });
reset();
const median = (values) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
async function measure(run) {
  const rows = [];
  for (let i = 0; i < samples + warmups; i++) {
    global.gc?.();
    reset();
    const cpu = process.cpuUsage(),
      memory = process.memoryUsage(),
      start = performance.now();
    const value = await run();
    const ms = performance.now() - start,
      used = process.cpuUsage(cpu),
      end = process.memoryUsage();
    if (i >= warmups)
      rows.push({
        ms,
        cpuMs: (used.user + used.system) / 1000,
        heapDelta: end.heapUsed - memory.heapUsed,
        rss: end.rss,
        rssDelta: end.rss - memory.rss,
        ...globalThis.__spectralReview,
      });
  }
  return {
    medianMs: median(rows.map((x) => x.ms)),
    p95Ms: Math.max(...rows.map((x) => x.ms)),
    samples: rows,
  };
}
try {
  const apis = [];
  const variants = [
    ["main", baseline],
    ["pr", null],
    ...(process.env.SPECTRAL_REVIEW_MICRO_ONLY ? [["pr-611", "6113766"]] : []),
  ];
  for (const [label, revision] of variants) {
    const historical = revision !== null;
    const outfile = `${dir}/${label}.cjs`;
    await build({
      stdin: {
        contents: `export {lintOpenApiWithRulesetResult} from './packages/oas-spectral/src/lint-openapi';export {attachYamlPositions} from './packages/oas-diagnostics/src/attach-positions';${historical ? "" : "export {createSpectralSourceResolver} from './packages/oas-spectral/src/source-position-resolver';"}`,
        resolveDir: root,
        loader: "ts",
      },
      bundle: true,
      platform: "node",
      format: "cjs",
      outfile,
      logLevel: "error",
      plugins: [
        {
          name: "review-source",
          setup(plugin) {
            plugin.onResolve(
              { filter: /^@apiora\/(oas-spectral|oas-diagnostics)$/ },
              (args) => ({
                path: `${root}/packages/${args.path.split("/")[1]}/src/index.ts`,
              }),
            );
            plugin.onResolve({ filter: /^[^./]/ }, (args) => {
              if (args.path.startsWith("node:"))
                return { path: args.path, external: true };
              return { path: req.resolve(args.path), external: true };
            });
            plugin.onLoad({ filter: /packages\/.*\/src\/.*\.ts$/ }, (args) => {
              let contents = historical
                ? execFileSync(
                    "git",
                    ["show", `${revision}:${args.path.slice(root.length + 1)}`],
                    { cwd: root, encoding: "utf8" },
                  )
                : readFileSync(args.path, "utf8");
              if (args.path.endsWith("/attach-positions.ts")) {
                contents = contents.replace(
                  "export const attachYamlPositions =",
                  "const originalAttach =",
                );
                contents += `\nexport const attachYamlPositions: typeof originalAttach = (...args) => {const m=globalThis.__spectralReview;const diagnostics=args[0];m.total=diagnostics.length;m.precise=diagnostics.filter(d=>d.line>1&&d.column!=null).length;m.fallback=diagnostics.filter(d=>d.path&&d.path!=='#'&&!(d.line>1&&d.column!=null)).length;const start=performance.now();try {const result=originalAttach(...args);m.located=result.filter(d=>d.line!=null).length;return result;}finally{m.enrichmentMs+=performance.now()-start;}};`;
              }
              if (args.path.endsWith("/yaml-position-resolver.ts")) {
                contents = contents.replace(
                  "export const createYamlPositionResolver =",
                  "const originalResolver =",
                );
                contents +=
                  "\nexport const createYamlPositionResolver: typeof originalResolver = (...args) => {globalThis.__spectralReview.resolvers++;return originalResolver(...args);};";
              }
              return { contents, loader: "ts" };
            });
          },
        },
      ],
    });
    apis.push([label, req(outfile)]);
  }
  const lib = await import(`${root}/packages/oas-spectral/dist/index.js`);
  const business = await lib.prepareRulesetBundle(
    `${root}/packages/oas-spectral`,
    "fixtures/business-bpce/ruleset.yaml",
  );
  const rulesets = [
    [
      "oas-default",
      await lib.resolveRuleset({ kind: "builtin", id: "oas-default" }),
    ],
    [
      "business-bpce",
      await lib.loadRulesetBundle(business.bytes, business.hash),
    ],
  ];
  report.rulesets = {
    businessHash: business.hash,
    versions: lib.getSpectralRuntimeVersions(),
  };
  for (const lines of [1000, 3000, 10000, 20000, 50000]) {
    const count = Math.floor((lines - 6) / 5);
    const source = [
      "openapi: 3.1.0",
      "info: {title: Operational Review API, version: 1.0.0}",
      "paths: {}",
      "components:",
      "  schemas:",
      ...Array.from(
        { length: count },
        (_, i) =>
          `    Model${i}:\n      type: object\n      properties:\n        name: {type: string}\n        child: {$ref: '#/components/schemas/Model0'}`,
      ),
      ...Array.from({ length: lines - 6 - count * 5 }, () => "# Padding"),
      "",
    ].join("\n");
    assert.equal(source.split("\n").length, lines);
    const sha256 = createHash("sha256").update(source).digest("hex");
    for (const [rulesetName, ruleset] of process.env.SPECTRAL_REVIEW_MICRO_ONLY
      ? []
      : rulesets) {
      const canonical = new Map();
      for (const attachPositions of [false])
        for (const [label, api] of apis) {
          let last;
          const measurement = await measure(async () => {
            if (!attachPositions) yaml.parse(source);
            last = await api.lintOpenApiWithRulesetResult(source, ruleset, {
              attachPositions,
            });
          });
          const diagnostics = last.diagnostics;
          const total = diagnostics.length,
            precise = diagnostics.filter(
              (d) => d.line > 1 && d.column != null,
            ).length;
          const payload = diagnostics.map(
            ({ code, severity, path, message }) => ({
              code,
              severity,
              path,
              message,
            }),
          );
          if (label === "main") canonical.set(attachPositions, payload);
          else assert.deepEqual(payload, canonical.get(attachPositions));
          const row = {
            label,
            lines,
            sha256,
            ruleset: rulesetName,
            mode: attachPositions ? "enriched-api" : "worker-core",
            quality: last.quality,
            total,
            precise,
            needsFallback: diagnostics.filter(
              (d) =>
                d.path && d.path !== "#" && !(d.line > 1 && d.column != null),
            ).length,
            ...measurement,
          };
          report.full.push(row);
          console.log(JSON.stringify({ full: row }));
        }
    }
    for (const countFallback of [0, 1, 5, 10, 50, 100, 1000])
      for (const [label, api] of apis) {
        // The retained source document is the one Spectral has already parsed for a lint run.
        reset();
        const doc = new core.Document(source, Yaml);
        const diagnostics = Array.from({ length: countFallback }, (_, i) => ({
          severity: "error",
          code: "review-missing",
          message: "Missing format",
          path: `#/components/schemas/Model${Math.floor((i * (count - 1)) / Math.max(1, countFallback - 1))}/properties/name/format`,
          line: 1,
          column: 1,
        }));
        const measurement = await measure(() => {
          const resolver = api.createSpectralSourceResolver?.(doc, source);
          const result = api.attachYamlPositions(diagnostics, source, resolver);
          assert.equal(result.length, countFallback);
          if (countFallback) assert(result.every((d) => d.line > 1));
          result.forEach((diagnostic, index) => {
            const modelIndex = Math.floor(
              (index * (count - 1)) / Math.max(1, countFallback - 1),
            );
            assert.equal(
              diagnostic.line,
              9 + modelIndex * 5,
              "Fallback must locate the selected model property",
            );
          });
        });
        const row = { label, lines, countFallback, sha256, ...measurement };
        report.fallback.push(row);
        console.log(JSON.stringify({ fallback: row }));
      }
  }
  writeFileSync(
    process.env.SPECTRAL_REVIEW_OUTPUT ?? `${dir}/results.json`,
    JSON.stringify(report, null, 2) + "\n",
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
