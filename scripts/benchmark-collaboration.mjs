// Opt-in Node experiment. Run after building the workspace packages.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";

assert(global.gc, "Run with node --expose-gc");
const root = resolve(import.meta.dirname, "..");
const studio = join(root, "packages/studio-spec");
const frontend = createRequire(join(root, "apps/frontend/package.json"));
const { build } = createRequire(
  frontend.resolve("@angular/build/package.json"),
)("esbuild");
const directory = mkdtempSync(join(tmpdir(), "studio-core-"));
const outfile = join(directory, "probe.cjs");
async function load() {
  try {
    await build({
      stdin: {
        contents: `
export {WorkingDocument} from './src/collaboration/document'
export {renameSchema} from './src/collaboration/schema-rename'
export {ModelingYamlDocument} from './src/modeling-yaml-document'
export {isOpenApiStudioContentTooLarge} from '@apiora/contracts'
export {Parser} from 'yaml'
`,
        resolveDir: studio,
      },
      bundle: true,
      platform: "node",
      format: "cjs",
      outfile,
    });
    return frontend(outfile);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
const {
  WorkingDocument,
  renameSchema,
  ModelingYamlDocument,
  isOpenApiStudioContentTooLarge,
  Parser,
} = await load();
const matrix = readFileSync(
  join(root, "docs/validation/performance-engineering-matrix.csv"),
  "utf8",
);
let parses = 0;
const parse = Parser.prototype.parse;
Parser.prototype.parse = function (...args) {
  parses++;
  return parse.apply(this, args);
};
const seed = (source) =>
  WorkingDocument.seed({ revision: "1", epoch: randomUUID() }, source);
const heap = () => process.memoryUsage().heapUsed;
const clean = async () => {
  await setImmediate();
  global.gc();
  await setImmediate();
  global.gc();
  return heap();
};
const round = (n) => Number(n.toFixed(4));
function summary(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const n = sorted.length;
  const p = (q) => round(sorted[Math.ceil(n * q) - 1]);
  return {
    n,
    median: round(
      (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2,
    ),
    q1: p(0.25),
    q3: p(0.75),
    ...(n >= 20 ? { p95: p(0.95) } : {}),
  };
}
function measurements() {
  const values = {};
  let peak = heap();
  return {
    measure(name, f, record = true) {
      const initial = parses;
      const start = performance.now();
      const result = f();
      const time = performance.now() - start;
      if (record) {
        const v = (values[name] ??= { times: [], parses: [] });
        v.times.push(time);
        v.parses.push(parses - initial);
      }
      peak = Math.max(peak, heap());
      return result;
    },
    report() {
      return {
        sampledPeak: peak,
        operations: Object.fromEntries(
          Object.entries(values).map(([name, v]) => [
            name,
            { ...summary(v.times), parses: [...new Set(v.parses)] },
          ]),
        ),
      };
    },
  };
}

// Same OpenAPI 3.1 model series as angular-performance-audit.mjs.
// Assert every byte against the P3 matrix before recording any timings.
function fixture(lines) {
  const rows = [
    "openapi: 3.1.0",
    "info:",
    "  title: Catalog 3.1.0 models " + lines,
    "  version: 1.0.0",
    "paths:",
    "  /customers:",
    "    get:",
    "      responses:",
    "        '200':",
    "          description: Customers",
    "components:",
    "  schemas:",
  ];
  const schema = (name, body) =>
    rows.push(
      "    " + name + ":",
      "      type: object",
      "      properties:",
      ...body.map((line) => "        " + line),
    );
  schema("Customer", [
    "name:",
    "  type: string",
    "code:",
    "  type: string",
    "rank:",
    "  type: integer",
  ]);
  const ref = "  $ref: '#/components/schemas/Customer'";
  schema("CustomerLink", [
    "owner:",
    ref,
    "child:",
    "  $ref: '#/components/schemas/CustomerLink'",
  ]);
  for (let i = 0; i < Math.min(500, Math.floor(lines / 22)); i++)
    schema("Item" + String(i).padStart(4, "0"), [
      "label:",
      "  type: string",
      "price:",
      "  type: number",
      "enabled:",
      "  type: boolean",
      "nested:",
      "  type: object",
      "  properties:",
      "    detail:",
      "      type: string",
      "owner:",
      ref,
    ]);
  rows.push("x-marker: &marker { label: 'é漢字' }", "x-copy: *marker");
  while (rows.length < lines - 1) rows.push("# catalog notes");
  rows.push("x-end: intact");
  const text = rows.join("\n");
  assert(
    matrix
      .split("\n")
      .some(
        (row) =>
          row.startsWith(lines + ",3.1.0,models,") &&
          row.split(",")[5] === createHash("sha256").update(text).digest("hex"),
      ),
  );
  assert(!isOpenApiStudioContentTooLarge(text));
  return text;
}

function operations(source, participants, profile) {
  const { measure } = profile;
  for (let iteration = -2; iteration < 20; iteration++) {
    const initialParses = parses;
    const time = (name, f) => measure(name, f, iteration >= 0);
    const owner = time("seed", () => seed(source));
    const bytes = time("encode", () => owner.encode().bytes.length);
    const peers = Array.from({ length: participants }, () => owner.fork());
    const vector = owner.vector();
    const positions = [
      "Catalog",
      "1.0.0",
      "Customers",
      "Customer:",
      "name:",
      "code:",
      "rank:",
      "intact",
    ].map((key) => source.indexOf(key));
    let expected = source;
    for (const [i, peer] of peers.entries()) {
      const at = positions[i];
      time("key", () => peer.edit(at, 0, "Z"));
      expected = time(
        "stringSplice",
        () => expected.slice(0, at + i) + "Z" + expected.slice(at + i),
      );
    }
    const deltas = peers.map((p) => p.encode(vector));
    time("converge", () => {
      for (const delta of deltas) owner.receive(delta);
      for (const peer of peers) peer.receive(owner.encode(peer.vector()));
    });
    for (const doc of [owner, ...peers]) assert.equal(doc.source, expected);
    const receiver = peers[0].fork();
    const clock = receiver.vector();
    owner.edit(0, 0, "#");
    const update = owner.encode(clock);
    time("receive", () => receiver.receive(update));
    assert.equal(receiver.source, owner.source);
    const header = "openapi: 3.1.0\ninfo: { title: New, version: 1.0.0 }\n";
    const original = owner.source;
    const end = original.indexOf("paths:");
    const edited = time("multilinePlain", () => header + original.slice(end));
    time("multiline", () => owner.edit(0, end, header));
    assert.equal(owner.source, edited);
    const paste = "# " + "a".repeat(64000) + "\n";
    const pasted = time("pastePlain", () => paste + edited);
    time("paste", () => owner.edit(0, 0, paste));
    assert.equal(owner.source, pasted);
    assert.equal(parses, initialParses);
    assert(
      !time("admission", () => isOpenApiStudioContentTooLarge(owner.source)),
    );
    if (iteration === 0) profile.sizes = { bytes, delta: update.bytes.length };
    for (const doc of [owner, receiver, ...peers]) doc.destroy();
  }
}

function forms(source, profile) {
  const title = (s) => s.source.replace("title: Catalog", "title: Products");
  const rename = (s) => renameSchema(s, "Customer", "Client");
  for (const [name, mutate] of [
    ["form", title],
    ["rename", rename],
  ]) {
    for (let i = -1; i < 5; i++) {
      const doc = seed(source);
      const base = ModelingYamlDocument.parse(source);
      assert(doc.projection);
      const expected =
        name === "form"
          ? title(base)
          : source
              .replace("    Customer:", "    Client:")
              .replaceAll("/Customer'", "/Client'");
      const plain = () =>
        profile.measure(
          name + "Plain",
          () => ModelingYamlDocument.parse(mutate(base)).source,
          i >= 0,
        );
      const shared = () =>
        profile.measure(
          name + "Shared",
          () => {
            const proposal = doc.plan(mutate);
            assert.equal(doc.apply(proposal).status, "applied");
            return doc.source;
          },
          i >= 0,
        );
      for (const run of i % 2 ? [shared, plain] : [plain, shared])
        assert.equal(run(), expected);
      doc.destroy();
    }
  }
}

async function refusal() {
  const source = "#".repeat(499999);
  const owner = seed(source),
    peer = owner.fork();
  owner.edit(0, 0, "A");
  peer.edit(0, 0, "B");
  const rejected = peer.encode(owner.vector());
  const cases = {
    preflight: (probe) => {
      assert.equal(probe.preflight(rejected), "oversized");
      return probe;
    },
    reset: () => {
      const replacement = owner.fork();
      const draft = peer.source;
      assert.equal(draft.length, 500000);
      return replacement;
    },
  };
  for (const [name, action] of Object.entries(cases)) {
    const times = [],
      cpu = [],
      memory = [];
    for (let i = -2; i < 20; i++) {
      const standby = owner.fork();
      const before = await clean(),
        usage = process.cpuUsage(),
        start = performance.now();
      const result = action(standby);
      const elapsed = performance.now() - start,
        used = process.cpuUsage(usage),
        growth = heap() - before;
      assert.equal(result.source, owner.source);
      result.destroy();
      standby.destroy();
      if (i >= 0) {
        times.push(elapsed);
        cpu.push((used.user + used.system) / 1000);
        memory.push(growth);
      }
    }
    console.log(
      JSON.stringify({
        name,
        elapsed: summary(times),
        cpuMs: summary(cpu),
        heapDelta: summary(memory),
      }),
    );
  }
  owner.destroy();
  peer.destroy();
}

async function lifecycle() {
  const source = fixture(1000);
  const probes = [];
  const before = await clean();
  function cycle() {
    const owner = seed(source);
    owner.edit(0, 0, "# temporary\n");
    const refs = [
      owner,
      owner.doc,
      owner.text,
      owner.history,
      owner.changed,
      owner.projection,
      owner.position(0),
      owner.encode().bytes,
    ];
    probes.push(refs.map((obj) => new WeakRef(obj)));
    owner.destroy();
  }
  for (let i = 0; i < 100; i++) cycle();
  const retained = await clean();
  const live = probes[0].map(
    (_, i) => probes.filter((row) => row[i].deref()).length,
  );
  assert(
    live.every((n) => n === 0),
    "Retained document objects after two collections",
  );
  const owner = seed(source);
  const bytes = [owner.encode().bytes.length];
  for (let i = 1; i <= 1000; i++) {
    owner.edit(0, 0, "a");
    owner.edit(0, 1, "");
    if ([10, 100, 1000].includes(i)) bytes.push(owner.encode().bytes.length);
  }
  assert.equal(owner.source, source);
  console.log(
    JSON.stringify({
      live,
      before,
      retained,
      bytes,
      sourceBytes: Buffer.byteLength(source),
      churnHeap: await clean(),
    }),
  );
  owner.destroy();
}

for (const lines of [1000, 3000, 10000, 20000]) {
  const source = fixture(lines);
  for (const participants of process.argv.includes("--eight")
    ? [1, 2, 4, 8]
    : [1, 2, 4]) {
    const before = await clean(),
      profile = measurements();
    operations(source, participants, profile);
    if (participants === 1) forms(source, profile);
    console.log(
      JSON.stringify({
        lines,
        participants,
        before,
        ...profile.sizes,
        ...profile.report(),
        retained: await clean(),
      }),
    );
  }
}
await refusal();
await lifecycle();
