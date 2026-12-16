// Summarize only anonymous output from angular-performance-audit.mjs and local build stats.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import os from "node:os";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
const req = createRequire(path.resolve("apps/frontend/package.json"));
const ts = req("typescript");
const app = "apps/frontend/src/app";
const src = fs
  .readdirSync(app, { recursive: true })
  .filter((x) => /\.ts$/.test(x) && !x.endsWith(".spec.ts"))
  .map((x) => path.resolve(app, x));
const js = src.map((f) => fs.readFileSync(f, "utf8"));
const all = js.join("\n");
const templates = fs
  .readdirSync(app, { recursive: true })
  .filter((x) => x.endsWith(".html"))
  .map((x) => fs.readFileSync(path.resolve(app, x), "utf8"))
  .join("\n");
const counts = {};
for (const name of [
  "signal",
  "computed",
  "effect",
  "untracked",
  "toObservable",
  "toSignal",
  "shareReplay",
  "NgZone",
  "markForCheck",
  "detectChanges",
  "subscribe",
  "takeUntilDestroyed",
  "unsubscribe",
  "switchMap",
  "concatMap",
  "mergeMap",
  "exhaustMap",
  "valueChanges",
  "statusChanges",
  "FormArray",
  "FormGroup",
  "addEventListener",
  "removeEventListener",
  "setTimeout",
  "setInterval",
  "as unknown as",
]) {
  counts[name] = (
    all.match(new RegExp("\\b" + name + "\\b", "g")) ?? []
  ).length;
}
const edges = new Map();
for (const [i, f] of src.entries()) {
  const refs = ts
    .preProcessFile(js[i])
    .importedFiles.map((m) => path.resolve(path.dirname(f), m.fileName));
  edges.set(
    f,
    refs
      .flatMap((r) => [r + ".ts", r + "/index.ts"])
      .filter((r) => src.includes(r)),
  );
}
const stack = new Set(),
  done = new Set(),
  cycles = [];
function visit(n) {
  if (stack.has(n)) {
    cycles.push(
      [...stack].slice([...stack].indexOf(n)).map((f) => path.basename(f)),
    );
    return;
  }
  if (done.has(n)) return;
  stack.add(n);
  edges.get(n).forEach(visit);
  stack.delete(n);
  done.add(n);
}
src.forEach(visit);
const metadata = {
  files: src.length,
  components: js.filter((s) => s.includes("@Component(")).length,
  onPush: js.filter(
    (s) =>
      s.includes("@Component(") && s.includes("ChangeDetectionStrategy.OnPush"),
  ).length,
  counts,
  loops: (templates.match(/@for\s*\(/g) ?? []).length,
  trackIndex: (templates.match(/track \$index/g) ?? []).length,
  cycles,
  big: src
    .map((f, i) => [path.basename(f), js[i].split("\n").length])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8),
};
const { outputs } = JSON.parse(
  fs.readFileSync(process.argv[2] + "/prod/stats.json"),
);
const loaded = new Set();
function add(f) {
  if (
    !outputs[f] ||
    (!f.endsWith(".js") && !f.endsWith(".css")) ||
    loaded.has(f)
  )
    return;
  loaded.add(f);
  for (const imp of outputs[f].imports)
    if (!imp.external && imp.kind !== "dynamic-import") add(imp.path);
}
Object.keys(outputs)
  .filter((f) => /^(main-|styles-)/.test(f))
  .forEach(add);
const groups = {},
  origins = new Map();
for (const [file, x] of Object.entries(outputs)) {
  if (!file.endsWith(".js") && !file.endsWith(".css")) continue;
  for (const [key, d] of Object.entries(x.inputs)) {
    const name = key
      .split("node_modules/")
      .pop()
      .split("/")
      .slice(0, key.split("node_modules/").pop().startsWith("@") ? 2 : 1)
      .join("/");
    if (loaded.has(file)) groups[name] = (groups[name] ?? 0) + d.bytesInOutput;
    if (d.bytesInOutput > 0) origins.set(key, (origins.get(key) ?? 0) + 1);
  }
}
metadata.bundle = {
  initial: [...loaded].reduce((a, k) => a + outputs[k].bytes, 0),
  initialParts: Object.fromEntries(
    Object.entries(groups)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12),
  ),
  repeated: [...origins.values()].filter((x) => x > 1).length,
  swaggerJs: Object.values(outputs).find((x) =>
    x.entryPoint?.endsWith("swagger-ui-bundle.js"),
  ).bytes,
  byLibrary: {},
};
for (const name of [
  "js-yaml",
  "yaml",
  "zod",
  "mermaid",
  "ace-builds",
  "swagger-ui-dist",
  "zone.js",
]) {
  const rows = Object.entries(outputs)
    .filter(([f]) => /\.(js|css)$/.test(f))
    .map(([f, d]) => [
      f,
      Object.entries(d.inputs)
        .filter(([k]) => k.includes("/node_modules/" + name + "/"))
        .reduce((a, [k, n]) => a + n.bytesInOutput, 0),
    ])
    .filter((x) => x[1] > 0);
  metadata.bundle.byLibrary[name] = {
    initial: rows.filter(([f]) => loaded.has(f)).reduce((a, r) => a + r[1], 0),
    all: rows.reduce((a, r) => a + r[1], 0),
  };
}

const [dir, file] = process.argv.slice(2);
const columns = [
  "ms",
  "cpuTask",
  "script",
  "layout",
  "style",
  "dom",
  "long",
  "max",
  "blocking",
  "eventMax",
  "http",
  "api",
  "puts",
  "mounts",
  "freeze",
];
const runs = {};
const sources =
  "matrix limits repeatSmall repeat ui uiB uiC coverage covB memoryB business bizB bizC biz20 biz20C biz20D transfer transfer20 edge edge2".split(
    " ",
  );
for (const name of sources) {
  const data = JSON.parse(
    fs.readFileSync(path.join(dir, name + ".json"), "utf8"),
  );
  assert.equal(data.blocked, 0, name);
  assert.equal(data.errors, 0, name);
  assert(data.rows.length > 0 && data.rows.every((row) => !row.failure), name);
  runs[name] = data;
}
const matrix = runs.matrix.rows;
assert.equal(matrix.length, 29);
assert.equal(matrix.filter((row) => row.full).length, 16);
assert.equal(
  new Set(matrix.map((row) => [row.version, row.lines, row.shape].join("/")))
    .size,
  29,
);
for (const name of ["repeatSmall", "repeat"])
  assert.equal(
    runs[name].rows.filter((row) => row.phase === "repeat").length,
    3,
  );
for (const name of ["ui", "uiB", "uiC"]) {
  const phases = Object.fromEntries(
    runs[name].rows.map((row) => [row.phase, row]),
  );
  assert(
    phases.drag.reordered &&
      phases.undoRedo.undo &&
      phases.undoRedo.redo &&
      phases.navigate.previewRetained,
    name,
  );
  assert.equal(phases.pagination.rendered, 40);
  assert.equal(phases.summary.puts, 2);
}
for (const name of ["coverage", "covB"]) {
  const phases = Object.fromEntries(
    runs[name].rows.map((row) => [row.phase, row]),
  );
  assert(
    phases.CDP.samples > 0 &&
      Object.keys(phases.open.hits).some((hit) => hit.endsWith(" _tick")),
    "Check the source map probes",
  );
}
assert.equal(runs.memoryB.rows.filter((row) => row.heapNodes).length, 6);
for (const name of ["transfer", "transfer20"])
  assert.equal(
    runs[name].rows.filter((row) => row.phase === "acePaste").length,
    3,
  );
assert.equal(runs.limits.rows.length, 13);
for (const row of runs.limits.rows) {
  const allowed =
    row.phase === "wide" ? row.units <= 500000 : row.lines <= 20000;
  if (row.phase !== "admission") assert.equal(row.enabled, allowed);
  if (row.phase !== "file") assert.equal(row.status, allowed ? 201 : 400);
}
for (const row of matrix) {
  if (row.lines > 20000) {
    assert.equal(row.status, 400);
    continue;
  }
  assert(
    row.full &&
      row.exactImport &&
      row.status === 201 &&
      row.saveStatus === 200 &&
      row.specPuts === 1,
  );
  assert(
    row.jobs === 2 &&
      row.piscina === 2 &&
      row.spectralMs.length === 2 &&
      row.stalePage === 409,
  );
}
for (const name of ["edge", "edge2"]) {
  const [row] = runs[name].rows;
  assert(row.current && row.exact && row.reopened && row.revisionDelta === 1);
}
for (const name of ["business", "bizB", "bizC", "biz20", "biz20C", "biz20D"]) {
  const row = runs[name].rows.at(-1);
  assert(row.changed && row.oldPage === 409 && row.pageCost.at(-1)[0] === 200);
}
const header = {
  base: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
  host: {
    os: os.type(),
    kernel: os.release(),
    arch: os.arch(),
    node: process.version,
    angular: req("@angular/core/package.json").version,
    playwright: req("@playwright/test/package.json").version,
  },
  viewport: [1480, 960],
  units: "ms, bytes, UTF-16 code units, heap before/after in MiB",
  measurementColumns: columns,
  pageCostColumns: ["items", "ms", "dom", "blocking"],
  cloneColumns: ["graph", "string", "slice", "move"],
  static: metadata,
};
// Keep one line per sample. Only the repeated timing objects become tuples.
function pack(key, value) {
  if (value && typeof value === "object" && Object.hasOwn(value, "cpuTask")) {
    assert.deepEqual(Object.keys(value), columns);
    return columns.map((k) => value[k]);
  }
  return value;
}
const runGroups = Object.entries(runs).map(
  ([name, { mode, chromium, blocked, errors, rows }]) => {
    const samples = rows
      .map((row) => "      " + JSON.stringify(row, pack))
      .join(",\n");
    return (
      '    "' +
      name +
      '": ' +
      JSON.stringify({ mode, chromium, blocked, errors }).slice(0, -1) +
      ',"rows":[\n' +
      samples +
      "\n    ]}"
    );
  },
);
fs.writeFileSync(
  file,
  JSON.stringify(header, null, 2).slice(0, -2) +
    ',\n  "runs": {\n' +
    runGroups.join(",\n") +
    "\n  }\n}\n",
);
