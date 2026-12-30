// Opt-in local profiling only. See docs/validation/angular-performance-audit.md.
import { checkImport, checkCycles } from "./angular-cycle-checks.mjs";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  existsSync,
  appendFileSync,
  unlinkSync,
} from "node:fs";
import { createServer, request } from "node:http";
import { createRequire, SourceMap } from "node:module";
import { resolve, extname, basename } from "node:path";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { performance } from "node:perf_hooks";

const [statePath, build, mode, output, ...parameters] = process.argv.slice(2);
assert(
  (build === "provision" && !mode) ||
    (output &&
      [
        "gate",
        "cycle",
        "metadata",
        "swagger",
        "bundle",
        "limits",
        "boundary",
        "business",
        "profile",
        "interactions",
        "memory",
        "repeat",
        "transfer",
      ].includes(mode)),
  "See docs/validation/angular-performance-audit.md for local run arguments",
);
const state = JSON.parse(readFileSync(statePath, "utf8"));
assert.match(state.dbName, /^modeling_review_[a-f0-9]{32}$/);
assert.equal(state.api, "http://127.0.0.1:3107");
assert.equal(new URL(state.databaseUrl).pathname, "/" + state.dbName);
assert(
  ["localhost", "127.0.0.1"].includes(new URL(state.databaseUrl).hostname),
);
const frontend = createRequire(
  new URL("../apps/frontend/package.json", import.meta.url),
);
const backend = createRequire(
  new URL("../apps/backend/package.json", import.meta.url),
);
const { chromium, expect } = frontend("@playwright/test");
const { load, CORE_SCHEMA } = frontend("js-yaml");
const db = new (backend("pg").Pool)({ connectionString: state.databaseUrl });
const ruleName = "Audit Business offline";
if (build === "provision" && !mode) {
  try {
    await provision();
  } finally {
    await db.end();
  }
  process.exit(0);
}
let root = resolve(build, "browser");
const port = mode === "gate" ? 4216 : 4200;
const origin = "http://127.0.0.1:" + port;
const assets = new Map();
const server = createServer((req, res) => {
  if (req.headers.host !== "127.0.0.1:" + port) {
    res.writeHead(403).end();
    return;
  }
  const path = new URL(req.url, origin).pathname;
  if (path.startsWith("/v1/")) {
    const proxied = request(
      {
        hostname: "127.0.0.1",
        port: 3107,
        path: req.url,
        method: req.method,
        headers: req.headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers);
        reply.pipe(res);
      },
    );
    proxied.on("error", () => res.writeHead(502).end());
    req.pipe(proxied);
    return;
  }
  if (path === "/config.json") {
    res.writeHead(200, { "content-type": "application/json" }).end("{}");
    return;
  }
  const file = resolve(root, "." + path);
  if (!file.startsWith(root + "/") || !existsSync(file) || path.endsWith("/")) {
    res
      .writeHead(200, {
        "content-type": "text/html",
        "cache-control": "no-store",
      })
      .end(readFileSync(root + "/index.html"));
    return;
  }
  const ext = extname(file);
  const mime = {
    ".css": "text/css",
    ".js": "application/javascript",
    ".woff2": "font/woff2",
    ".svg": "image/svg+xml",
    ".json": "application/json",
    ".png": "image/png",
  };
  if (!assets.has(file)) {
    const raw = readFileSync(file);
    const gzip =
      [".css", ".js", ".json", ".svg"].includes(ext) && raw.length > 1024;
    assets.set(file, { data: gzip ? gzipSync(raw) : raw, gzip });
  }
  const { data, gzip } = assets.get(file);
  res.writeHead(200, {
    "content-type": mime[ext] ?? "application/octet-stream",
    "cache-control": "max-age=3600",
    ...(gzip ? { "content-encoding": "gzip" } : {}),
  });
  res.end(data);
});
await new Promise((r) => server.listen(port, "127.0.0.1", r));
const browser = await chromium.launch({
  args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
});
const results = {
  chromium: browser.version(),
  mode,
  rows: [],
  blocked: 0,
  errors: 0,
};
function checkpoint(row) {
  results.rows.push(row);
  writeFileSync(output, JSON.stringify(results, null, 2) + "\n");
  console.log(mode, row.lines ?? row.phase, row.status ?? row.failure ?? "ok");
}
const round = (n) => Math.round(n * 10) / 10;
const digest = (s) => createHash("sha256").update(s).digest("hex");
function fixture(lines, version, shape = "models") {
  const legacy = version === "2.0";
  const ref = legacy ? "#/definitions/" : "#/components/schemas/";
  const indent = legacy ? "  " : "    ";
  const rows = [
    legacy ? 'swagger: "2.0"' : "openapi: " + version,
    "info:",
    "  title: Catalog " + version + " " + shape + " " + lines,
    "  version: 1.0.0",
    "paths:",
    "  /customers:",
    "    get:",
    "      responses:",
    "        '200':",
    "          description: Customers",
    ...(legacy ? ["definitions:"] : ["components:", "  schemas:"]),
  ];
  function schema(body) {
    rows.push(...body.map((s) => indent + s));
  }
  schema([
    "Customer:",
    "  type: object",
    "  properties:",
    "    name:",
    "      type: string",
    "    code:",
    "      type: string",
    "    rank:",
    "      type: integer",
  ]);
  schema([
    "CustomerLink:",
    "  type: object",
    "  properties:",
    "    owner:",
    "      $ref: '" + ref + "Customer'",
    "    child:",
    "      $ref: '" + ref + "CustomerLink'",
  ]);
  const count = shape === "models" ? Math.min(500, Math.floor(lines / 22)) : 0;
  for (let i = 0; i < count; i++) {
    schema([
      "Item" + String(i).padStart(4, "0") + ":",
      "  type: object",
      "  properties:",
      "    label:",
      "      type: string",
      "    price:",
      "      type: number",
      "    enabled:",
      "      type: boolean",
      "    nested:",
      "      type: object",
      "      properties:",
      "        detail:",
      "          type: string",
      "    owner:",
      "      $ref: '" + ref + "Customer'",
    ]);
  }
  rows.push("x-marker: &marker { label: 'é漢字' }", "x-copy: *marker");
  const padding = shape === "models" ? "# catalog notes" : "#";
  while (rows.length < lines - 1) rows.push(padding);
  rows.push("x-end: intact");
  assert.equal(rows.length, lines);
  return rows.join("\n");
}
async function api(path, method = "GET", body, headers = {}) {
  const response = await fetch(state.api + "/v1" + path, {
    method,
    headers: {
      authorization: "Bearer " + state.token,
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return response;
}
async function json(path) {
  const r = await api(path);
  if (!r.ok) throw Error("Read " + r.status);
  return r.json();
}
async function published(id, old = null) {
  for (let i = 0; i < 240; i++) {
    const current = await json("/projects/" + id + "/lint");
    if (
      current.status === "succeeded" &&
      !current.stale &&
      current.publicationId &&
      current.publicationId !== old
    )
      return current;
    if (["failed", "degraded"].includes(current.status))
      throw Error("lint " + current.status);
    await delay(250);
  }
  throw Error("Publication observation deadline");
}
async function admission(source, row) {
  const start = performance.now();
  const r = await api("/projects/import", "POST", {
    content: source,
    title: "Catalog " + randomUUID(),
  });
  Object.assign(row, {
    status: r.status,
    importMs: round(performance.now() - start),
    bytes: Buffer.byteLength(source),
    units: source.length,
    sha: digest(source).slice(0, 12),
  });
  if (!r.ok) {
    row.sizeMessage = (await r.text()).includes("20,000");
    return;
  }
  const { id } = await r.json();
  const saved = await json("/projects/" + id + "/spec");
  row.exactImport = source === saved.content;
  assert.deepEqual(
    load(saved.content, { schema: CORE_SCHEMA }),
    load(source, { schema: CORE_SCHEMA }),
  );
  const lint = await published(id);
  row.publishMs = round(performance.now() - start);
  row.diagnostics = lint.total;
  return { id, saved, lint };
}
async function session(workspaceToken = state.token) {
  const context = await browser.newContext({
    viewport: { width: 1480, height: 960 },
    serviceWorkers: "block",
    proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1" },
  });
  await context.addInitScript((token) => {
    if (location.href === "about:blank") return;
    sessionStorage.setItem("apiora.workspace.token", token);
    const runs = (window.audit = {
      long: [],
      events: [],
      swagger: 0,
      freezes: 0,
      scroll: [],
    });
    new PerformanceObserver((list) =>
      runs.long.push(...list.getEntries().map((e) => e.duration)),
    ).observe({ type: "longtask" });
    new PerformanceObserver((list) =>
      runs.events.push(
        ...list
          .getEntries()
          .filter((e) => e.interactionId)
          .map((e) => e.duration),
      ),
    ).observe({ type: "event", durationThreshold: 16 });
    new MutationObserver((list) => {
      for (const entry of list) {
        if (
          entry.target.classList?.contains("swagger-preview__host") &&
          entry.addedNodes.length
        )
          runs.swagger++;
        if (
          entry.target.classList?.contains("swagger-preview__freeze") &&
          entry.addedNodes.length
        )
          runs.freezes++;
      }
    }).observe(document, { subtree: true, childList: true });
  }, workspaceToken);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  const traffic = [];
  page.on("pageerror", () => results.errors++);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (![origin, "null"].includes(u.origin)) results.blocked++;
    traffic.push({ method: r.method(), path: u.pathname });
  });
  return { page, context, cdp, traffic };
}
async function metric(cdp) {
  return Object.fromEntries(
    (await cdp.send("Performance.getMetrics")).metrics.map((m) => [
      m.name,
      m.value,
    ]),
  );
}
async function paint(page) {
  return page.evaluate(
    () =>
      new Promise((r) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => r(performance.now())),
        ),
      ),
  );
}
async function measure(s, action) {
  const { page, cdp, traffic } = s;
  const prev = await metric(cdp),
    index = traffic.length;
  await page.evaluate(() => {
    if (window.audit) {
      window.audit.long = [];
      window.audit.events = [];
      window.audit.swagger = window.audit.freezes = 0;
    }
  });
  const start = performance.now();
  await action();
  await paint(page);
  const ms = round(performance.now() - start);
  const next = await metric(cdp);
  const view = await page.evaluate(() => ({
    ...window.audit,
    dom: document.getElementsByTagName("*").length,
    specEnd: performance
      .getEntriesByType("resource")
      .find((r) => new URL(r.name).pathname.endsWith("/spec"))?.responseEnd,
    now: performance.now(),
  }));
  const calls = traffic.slice(index);
  const delta = (k) => round((next[k] - prev[k]) * 1000);
  return {
    ms,
    cpuTask: delta("TaskDuration"),
    script: delta("ScriptDuration"),
    layout: delta("LayoutDuration"),
    style: delta("RecalcStyleDuration"),
    heap: next.JSHeapUsedSize,
    hydrationMs:
      index === 0 && view.specEnd ? round(view.now - view.specEnd) : undefined,
    dom: view.dom,
    long: view.long.length,
    max: Math.max(0, ...view.long),
    blocking: view.long.reduce((a, t) => a + t - 50, 0),
    eventMax: Math.max(0, ...view.events),
    http: calls.length,
    api: calls.filter((c) => c.path.startsWith("/v1/")).length,
    puts: calls.filter((c) => c.method === "PUT" && c.path.endsWith("/spec"))
      .length,
    mounts: view.swagger,
    freeze: view.freezes,
  };
}
const model = ".modeling-explorer__model-name";
const field = 'input.field-row__name[title="name"]';
const route = (id) => origin + "/workspace/projects/" + id + "/modeling";
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function open(page, id) {
  await page.goto(route(id), { waitUntil: "domcontentloaded" });
  await page.locator(model).first().waitFor();
}
async function ready(page) {
  await page
    .locator(".swagger-preview__host .swagger-ui")
    .first()
    .waitFor({ state: "attached" });
}
async function selectCustomer(page) {
  await page
    .locator(model)
    .filter({ hasText: /^\s*Customer\s*$/ })
    .first()
    .click();
  await page.locator(field).waitFor();
}
async function download(page) {
  const pending = page.waitForEvent("download");
  await button(page, "Export").click();
  return readFileSync(await (await pending).path(), "utf8");
}
async function trace(id) {
  const jobs = (
    await db.query("SELECT id,status FROM lint_jobs WHERE project_id=$1", [id])
  ).rows;
  const entries = readFileSync(state.directory + "/trace.jsonl", "utf8")
    .trim()
    .split("\n")
    .filter(
      (x) =>
        x.includes('"phase":"piscina.run"') ||
        x.includes('"phase":"spectral.run"'),
    )
    .map((x) => JSON.parse(x));
  const runs = entries.filter(
    (x) => jobs.some((j) => j.id === x.jobId) && x.phase === "piscina.run",
  );
  const phases = entries.filter(
    (x) =>
      x.phase === "spectral.run" &&
      runs.some(
        (r) =>
          r.snapshotHash === x.snapshotHash &&
          x.origin + x.start >= r.origin + r.start &&
          x.origin + x.end <= r.origin + r.end,
      ),
  );
  return {
    jobs: jobs.length,
    jobStatuses: jobs.map((job) => job.status),
    superseded: jobs.filter((job) => job.status === "superseded").length,
    succeeded: jobs.filter((job) => job.status === "succeeded").length,
    piscina: runs.length,
    spectralMs: phases.map((x) => round(x.end - x.start)),
  };
}
function stage(row, name) {
  row.at = name;
}
async function cycle(source, row) {
  const project = await admission(source, row);
  if (!checkImport(row)) return;
  const { id, saved } = project;
  // Import may enqueue a separate ruleset promotion. Isolate jobs caused by the edit.
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT count(*)::int AS pending FROM ruleset_promotions WHERE target_project_id=$1 AND completed_at IS NULL",
            [id],
          )
        ).rows[0].pending,
      { timeout: 90000 },
    )
    .toBe(0);
  await expect
    .poll(
      async () =>
        (
          await db.query(
            "SELECT count(*)::int AS pending FROM lint_jobs WHERE project_id=$1 AND status IN ('queued','running')",
            [id],
          )
        ).rows[0].pending,
      { timeout: 90000 },
    )
    .toBe(0);
  const lint = await published(id);
  const initial = await trace(id);
  row.importStatuses = initial.jobStatuses;
  assert.equal(initial.jobs, initial.succeeded + initial.superseded);
  const s = await session(),
    { page, context } = s;
  try {
    const { cdp } = s;
    const profileYaml = process.env.APIORA_YAML_PROFILE === "1";
    if (profileYaml) {
      await cdp.send("Profiler.enable");
      await cdp.send("Profiler.startPreciseCoverage", {
        callCount: true,
        detailed: false,
      });
    }
    const sample = async (name) => {
      if (profileYaml)
        row[name] = calls(await cdp.send("Profiler.takePreciseCoverage"));
    };
    stage(row, "cold");
    row.cold = await measure(s, () => open(page, id));
    stage(row, "preview");
    row.preview = await measure(s, () => ready(page));
    row.models = await page.locator(model).count();
    await sample("openCalls");
    stage(row, "warm");
    row.warm = await measure(s, () => open(page, id));
    await ready(page);
    stage(row, "filter");
    const search = page.locator("#model-explorer-search");
    row.filter = await measure(s, () => search.fill("Customer"));
    await search.clear();
    stage(row, "selection");
    row.select = await measure(s, () => selectCustomer(page));
    const put = page.waitForResponse(
      (r) => r.request().method() === "PUT" && r.url().endsWith("/spec"),
      { timeout: 30000 },
    );
    put.catch(() => {});
    await sample("warmCalls");
    stage(row, "edit");
    const t = performance.now();
    row.edit = await measure(s, async () => {
      const f = page.locator(field);
      await f.fill("displayName");
      await page.keyboard.press("Tab");
    });
    stage(row, "save");
    const preAck = await metric(cdp);
    const reply = await put;
    const atReply = await metric(cdp);
    await paint(page);
    const afterAck = await metric(cdp);
    row.ackTaskMs = round(
      (afterAck.TaskDuration - atReply.TaskDuration) * 1000,
    );
    row.saveTaskMs = round(
      (afterAck.TaskDuration - preAck.TaskDuration) * 1000,
    );
    row.saveMs = round(performance.now() - t);
    row.saveStatus = reply.status();
    assert.equal(reply.status(), 200);
    const persisted = await json("/projects/" + id + "/spec");
    assert.notEqual(saved.etag, persisted.etag);
    assert.equal(persisted.content, reply.request().postDataJSON().content);
    stage(row, "publication");
    const latest = await published(id, lint.publicationId);
    await sample("editAndSaveCalls");
    row.saveToPublishedMs = round(performance.now() - t);
    row.stalePage = (
      await api(
        "/projects/" +
          id +
          "/lint/diagnostics?limit=20&publicationId=" +
          lint.publicationId,
      )
    ).status;
    assert.equal(row.stalePage, 409);
    row.latestDiagnostics = latest.total;
    const expected = load(source, { schema: CORE_SCHEMA });
    const schemas = expected.definitions ?? expected.components.schemas;
    const props = schemas.Customer.properties;
    props.displayName = props.name;
    delete props.name;
    stage(row, "persisted");
    const actual = load(persisted.content, { schema: CORE_SCHEMA });
    for (const key of Object.keys(expected))
      assert.deepEqual(actual[key], expected[key]);
    stage(row, "export");
    const exported = await download(page);
    assert.equal(exported, persisted.content);
    assert.deepEqual(load(exported, { schema: CORE_SCHEMA }), expected);
    stage(row, "reopen");
    await open(page, id);
    await page
      .locator(model)
      .filter({ hasText: /^\s*Customer\s*$/ })
      .first()
      .click();
    await page.locator('input.field-row__name[title="displayName"]').waitFor();
    assert.equal(await download(page), exported);
    row.apiRequests = s.traffic.filter((c) => c.path.startsWith("/v1/")).length;
    row.maxSampledHeap = Math.max(
      ...[row.cold, row.warm, row.preview, row.edit].map((m) => m.heap),
      afterAck.JSHeapUsedSize,
    );
    await cdp.send("HeapProfiler.collectGarbage");
    row.retainedHeap = (await metric(cdp)).JSHeapUsedSize;
    row.specPuts = s.traffic.filter(
      (c) => c.method === "PUT" && c.path.endsWith("/spec"),
    ).length;
    Object.assign(row, await trace(id));
    row.editJobs = row.jobs - initial.jobs;
    row.editRuns = row.piscina - initial.piscina;
    assert.equal(row.editJobs, 1);
    assert.equal(row.editRuns, 1);
    assert.equal(row.succeeded, initial.succeeded + 1);
    assert.equal(row.jobs, row.succeeded + row.superseded);
    assert.equal(row.specPuts, 1);
    row.full = true;
    delete row.at;
  } finally {
    await context.close();
  }
}

async function special() {
  const idSuffix = parameters[0] ?? "sample";
  if (mode === "limits") return limits();
  if (mode === "boundary") return boundary(idSuffix);
  if (mode === "business") await provision();
  const lines = Number(parameters[1] ?? 3000);
  const source = fixture(lines, "3.1.0").replace(
    "title: Catalog",
    "title: " + mode + " " + idSuffix + " Catalog",
  );
  const row = { phase: "initial", lines };
  const project = await admission(source, row);
  checkpoint(row);
  assert(project, "use a new run label");
  const s = await session();
  const { page, context } = s;
  try {
    if (mode === "profile") return await profile(project, s);
    if (mode === "memory") return await memory(project, s, idSuffix);
    if (mode === "business") return await business(project, s);
    if (mode === "transfer") return await transfer(project, s);
    if (mode === "repeat") {
      for (let i = 0; i < 3; i++) {
        const run = i === 0 ? s : await session();
        try {
          const sample = { phase: "repeat", sample: i + 1 };
          for (const label of ["cold", "warm"]) {
            sample[label] = await measure(run, () =>
              open(run.page, project.id),
            );
            sample[label + "Preview"] = await measure(run, () =>
              ready(run.page),
            );
            sample[label + "Js"] = await run.page.evaluate(() => {
              const js = performance
                .getEntriesByType("resource")
                .filter((e) => e.name.endsWith(".js"));
              return {
                count: js.length,
                transfer: js.reduce((a, e) => a + e.transferSize, 0),
                decoded: js.reduce((a, e) => a + e.decodedBodySize, 0),
              };
            });
          }
          await selectCustomer(run.page);
          const search = run.page.locator("#model-explorer-search");
          sample.search = await measure(run, () => search.fill("Item000"));
          sample.restore = await measure(run, () => search.clear());
          checkpoint(sample);
        } finally {
          if (run !== s) await run.context.close();
        }
      }
      return;
    }
    await interactions(project, s);
  } finally {
    await context.close();
  }
}
async function limits() {
  const s = await session(),
    { page, context } = s;
  try {
    await page.goto(origin + "/workspace/projects");
    await button(page, "New project").first().click();
    await button(page, "Import").first().click();
    const field = page.locator(".openapi-import-modal__file-input");
    for (const n of [19999, 20000, 20001, 30000, 50000, 100000]) {
      const source = fixture(n, "3.0.3", "sparse");
      const start = performance.now();
      await field.setInputFiles({
        name: "case" + n + ".yaml",
        mimeType: "application/yaml",
        buffer: Buffer.from(source),
      });
      await page
        .locator(".openapi-import-modal__filename")
        .filter({ hasText: "case" + n })
        .waitFor();
      checkpoint({
        phase: "file",
        lines: n,
        bytes: Buffer.byteLength(source),
        enabled: await button(page, "Open in OAS Edit").isEnabled(),
        ms: round(performance.now() - start),
      });
    }
    for (const units of [499999, 500000, 500001]) {
      const base = fixture(1000, "3.0.3", "sparse").replace(
        "title: Catalog",
        "title: Bytes " + units + " " + parameters[0],
      );
      const source = base + "\n#" + "界".repeat(units - base.length - 2);
      const row = { phase: "wide", units };
      await field.setInputFiles({
        name: "wide" + units + ".yaml",
        mimeType: "application/yaml",
        buffer: Buffer.from(source),
      });
      await page
        .locator(".openapi-import-modal__filename")
        .filter({ hasText: "wide" + units })
        .waitFor();
      row.enabled = await button(page, "Open in OAS Edit").isEnabled();
      await admission(source, row);
      assert.equal(row.status, units > 500000 ? 400 : 201);
      checkpoint(row);
    }
    for (const units of [20001, 30000, 50000, 100000]) {
      const row = { phase: "admission", lines: units };
      await admission(fixture(units, "3.0.3", "sparse"), row);
      assert.equal(row.status, 400);
      checkpoint(row);
    }
  } finally {
    await context.close();
  }
}
async function interactions(project, s) {
  const { page } = s;
  const { id } = project;
  const step = async (phase, action) => {
    const row = { phase };
    try {
      row.stats = await measure(s, () => action(row));
      checkpoint(row);
    } catch (error) {
      row.failure = error.name;
      checkpoint(row);
      throw error;
    }
  };
  const models = page.locator(".modeling-explorer__model-row");
  await open(page, id);
  await ready(page);
  await step("scroll", async (row) => {
    row.frames = await page
      .locator(model)
      .first()
      .evaluate(async (el) => {
        let list = el;
        while (list.parentElement && list.scrollHeight <= list.clientHeight + 1)
          list = list.parentElement;
        const frames = [];
        let last = performance.now();
        for (let i = 1; i <= 60; i++) {
          list.scrollTop = ((list.scrollHeight - list.clientHeight) * i) / 60;
          const t = await new Promise((r) => requestAnimationFrame(r));
          frames.push(t - last);
          last = t;
        }
        const distance = list.scrollTop;
        list.scrollTop = 0;
        return {
          distance,
          over25: frames.filter((t) => t > 25).length,
          p95: Math.round(frames.sort((a, b) => a - b)[56]),
        };
      });
  });
  await step("nested", () =>
    models.filter({ hasText: "Item0001" }).locator(model).click(),
  );
  const caret = page.locator(".field-row__caret").first();
  await step("toggle", () => caret.click());
  await step("restore", () => caret.click());
  await selectCustomer(page);
  const handles = page.locator(".field-row__drag");
  await step("drag", async (row) => {
    const before = await page
      .locator("input.field-row__name")
      .evaluateAll((els) => els.map((e) => e.value));
    const a = await handles.last().boundingBox(),
      b = await handles.first().boundingBox();
    await page.mouse.move(a.x + 6, a.y + 6);
    await page.mouse.down();
    await page.mouse.move(b.x + 6, b.y + 2, { steps: 10 });
    await page.mouse.up();
    row.reordered =
      JSON.stringify(before) !==
      JSON.stringify(
        await page
          .locator("input.field-row__name")
          .evaluateAll((els) => els.map((e) => e.value)),
      );
  });
  const remove = button(page, "Delete field");
  const count = await remove.count();
  await step("add", async () => {
    await button(page, "Add schema or property").click();
    await expect(remove).toHaveCount(count + 1);
  });
  await step("remove", async () => {
    await remove.last().click();
    await expect(remove).toHaveCount(count);
  });
  await step("rename", async () => {
    await models
      .filter({ hasText: /^\s*Customer\s*$/ })
      .getByRole("button", { name: "Rename model" })
      .click();
    await page.locator("input.modeling-explorer__model-name").fill("Client");
    await page.keyboard.press("Enter");
  });
  const path = "/projects/" + id + "/spec";
  await expect
    .poll(async () => (await json(path)).content.includes("/schemas/Client"), {
      timeout: 15000,
    })
    .toBe(true);
  const changed = load(await download(page), { schema: CORE_SCHEMA });
  assert.equal(
    changed.components.schemas.CustomerLink.properties.owner.$ref,
    "#/components/schemas/Client",
  );
  await step("aceOpen", async () => {
    await button(page, "Code Editor").click();
    await page.locator(".ace_line").first().waitFor();
  });
  const read = () =>
    page.evaluate(() =>
      window.ace.edit(document.querySelector(".ace_editor")).getValue(),
    );
  const initial = await read();
  const set = (text) =>
    page.evaluate(
      (value) =>
        window.ace
          .edit(document.querySelector(".ace_editor"))
          .setValue(value, -1),
      text,
    );
  await step("syntaxError", async () => {
    await set("openapi: [");
    await page.waitForFunction(
      () =>
        window.ace
          .edit(document.querySelector(".ace_editor"))
          .session.getAnnotations().length > 0,
    );
  });
  await step("annotation", async () => {
    await set(initial.replace(/^\s+version:.*\n/m, ""));
    await page
      .locator(".openapi-yaml-editor__problem-item")
      .filter({ hasText: "info.version" })
      .first()
      .waitFor();
  });
  await step("navigate", async (row) => {
    await page
      .locator(".openapi-yaml-editor__problem-item")
      .filter({ hasText: "info.version" })
      .first()
      .click();
    row.cursor = await page.evaluate(
      () =>
        window.ace
          .edit(document.querySelector(".ace_editor"))
          .getCursorPosition().row,
    );
    assert.equal(row.cursor, initial.split("\n").indexOf("info:"));
    row.previewRetained =
      (await page.locator(".swagger-preview__host .swagger-ui").count()) > 0;
  });
  await step("paste", async () => {
    await page.locator(".ace_editor").click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.insertText(initial);
  });
  await step("type", async () => {
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.type("# catalog notes", { delay: 20 });
    await page.keyboard.press("Enter");
  });
  await step("undoRedo", async (row) => {
    const edited = await read();
    await page.keyboard.press("ControlOrMeta+z");
    row.undo = (await read()) !== edited;
    await page.keyboard.press("ControlOrMeta+Shift+z");
    row.redo = (await read()) === edited;
  });

  await step("rapidRevisions", async () => {
    for (const tag of ["first", "second", "latest"])
      await set(initial + "\nx-run: " + tag + "\n");
    await expect
      .poll(async () => (await json(path)).content.includes("x-run: latest"), {
        timeout: 15000,
      })
      .toBe(true);
    await expect
      .poll(async () => (await published(id, project.lint.publicationId)).stale)
      .toBe(false);
  });
  assert.equal(
    load(await download(page), { schema: CORE_SCHEMA })["x-run"],
    "latest",
  );
  const summary = await published(id, project.lint.publicationId);
  const items = page.locator("app-project-linter-panel apiora-problem-item");
  await step("lintOpen", async (row) => {
    await button(page, "Linter").first().click();
    await items.first().waitFor();
    row.total = summary.total;
    row.rendered = await items.count();
  });
  await step("pagination", async (row) => {
    const count = await items.count();
    await page
      .locator(".project-linter-panel__list")
      .evaluate((el) => (el.scrollTop = el.scrollHeight));
    await expect.poll(() => items.count()).toBeGreaterThan(count);
    row.rendered = await items.count();
  });
  await step("severity", async () => {
    await page.locator(".project-linter-panel__filter--warn").click();
    await items.first().waitFor();
  });
  await step("diagnostic", () => items.first().click());
  await step("rulesets", async (row) => {
    await page.locator(".project-ruleset-picker__trigger").first().click();
    const choice = page.locator(".project-ruleset-picker__option:enabled");
    row.choices = await choice.count();
    // Only the dedicated business scenario changes the active ruleset.
  });
  checkpoint({
    phase: "summary",
    ...(await trace(id)),
    puts: s.traffic.filter(
      (c) => c.method === "PUT" && c.path.endsWith("/spec"),
    ).length,
  });
}

// A separate optimized build with local source maps keeps the timed runs uninstrumented.
const maps = new Map();
function location(url, line, column) {
  if (!url.startsWith(origin + "/")) return "";
  const file = root + "/" + basename(url);
  if (!maps.has(file)) {
    if (!existsSync(file + ".map")) return "";
    const payload = JSON.parse(readFileSync(file + ".map", "utf8"));
    const text = readFileSync(file, "utf8");
    const starts = [0];
    for (let i = 0; i < text.length; i++)
      if (text[i] === "\n") starts.push(i + 1);
    maps.set(file, { map: new SourceMap(payload), starts, payload, text });
  }
  const { map, starts, payload, text } = maps.get(file);
  if (line === null) {
    let low = 0,
      high = starts.length;
    while (low + 1 < high) {
      const mid = (low + high) >> 1;
      if (starts[mid] <= column) low = mid;
      else high = mid;
    }
    line = low;
    column -= starts[low];
  }
  const loc = map.findEntry(line, column);
  if (!loc.originalSource) return "";
  const i = payload.sources.indexOf(loc.originalSource);
  const src = payload.sourcesContent[i];
  const label = basename(loc.originalSource) + ":" + (loc.originalLine + 1);
  return {
    label,
    src,
    index: loc.originalLine,
    text,
    offset: starts[line] + column,
  };
}
function calls(coverage) {
  const counts = {};
  for (const file of coverage.result) {
    if (!file.url.startsWith(origin + "/") || !file.url.endsWith(".js"))
      continue;
    for (const fn of file.functions) {
      const { count, startOffset } = fn.ranges[0];
      if (!count) continue;
      const hit = location(file.url, null, startOffset);
      if (!hit || !hit.src) continue;
      if (
        !/(_debug_node-chunk.mjs|Document.js|js-yaml.mjs|public-api.js|modeling-graph-safety.ts|snapshots.ts|project-modeling.page.ts|swagger-preview.component.ts|modeling-yaml-document.ts|project-spec-session.write.ts|modeling-explorer.component.ts|modeling-field-row.component.ts)$/.test(
          hit.label.split(":")[0],
        )
      )
        continue;
      if (
        !/^(?:_debug_node-chunk.mjs:(?:12283|5670)|Document.js:(?:280|320)|public-api.js:43|js-yaml.mjs:(?:2301|2936)|modeling-graph-safety.ts:14|snapshots.ts:131|swagger-preview.component.ts:(?:82|139|116))$/.test(
          hit.label,
        ) &&
        fn.functionName !== "template"
      )
        continue;
      const label = hit.label + " " + fn.functionName;
      counts[label] = (counts[label] ?? 0) + count;
    }
  }
  return counts;
}
async function profile(project, s) {
  const { id } = project,
    { cdp, page } = s;
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.startPreciseCoverage", {
    callCount: true,
    detailed: false,
  });
  const events = [];
  cdp.on("Tracing.dataCollected", (e) => {
    for (const t of e.value)
      if (
        t.ph === "X" &&
        [
          "Paint",
          "Layout",
          "PrePaint",
          "UpdateLayoutTree",
          "v8.compile",
          "EvaluateScript",
        ].includes(t.name)
      )
        events.push([t.name, t.dur]);
  });
  await cdp.send("Tracing.start", {
    categories: "devtools.timeline,v8",
    transferMode: "ReportEvents",
  });
  await cdp.send("Profiler.start");
  async function capture(phase, fn) {
    await cdp.send("Profiler.takePreciseCoverage");
    await fn();
    await paint(page);
    const hits = calls(await cdp.send("Profiler.takePreciseCoverage"));
    checkpoint({ phase, hits });
  }
  await capture("open", async () => {
    await open(page, id);
    await ready(page);
  });
  await capture("filter", () =>
    page.locator("#model-explorer-search").fill("Customer"),
  );
  await page.locator("#model-explorer-search").clear();
  await selectCustomer(page);
  const update = page.waitForResponse(
    (r) => r.request().method() === "PUT" && r.url().endsWith("/spec"),
  );
  await capture("edit", async () => {
    await page.locator(field).fill("customerName");
    await page.keyboard.press("Tab");
  });
  await capture("save", async () => {
    await update;
    await published(id, project.lint.publicationId);
  });
  await capture("ace", async () => {
    await button(page, "Code Editor").click();
    await page.locator(".ace_line").first().waitFor();
  });
  const beforePaste = await page.evaluate(() =>
    window.ace.edit(document.querySelector(".ace_editor")).getValue(),
  );
  await capture("paste", async () => {
    await page.locator(".ace_editor").click();
    await page.keyboard.press("ControlOrMeta+a");
    const text = await page.evaluate(() =>
      window.ace.edit(document.querySelector(".ace_editor")).getValue(),
    );
    await page.keyboard.insertText(text + "\nx-pass: true\n");
  });
  await capture("hidden", async () => {
    await button(page, "Linter").first().click();
    await page.locator("app-project-linter-panel").waitFor();
    await page.evaluate(
      (text) =>
        window.ace
          .edit(document.querySelector(".ace_editor"))
          .setValue(text + "\nx-panel: hidden\n", -1),
      beforePaste,
    );
    await expect
      .poll(
        async () =>
          (await json("/projects/" + id + "/spec")).content.includes(
            "x-panel: hidden",
          ),
        { timeout: 15000 },
      )
      .toBe(true);
  });
  const { profile: sample } = await cdp.send("Profiler.stop");
  const done = new Promise((r) => cdp.once("Tracing.tracingComplete", r));
  await cdp.send("Tracing.end");
  await done;
  await cdp.send("Profiler.stopPreciseCoverage");
  const files = {};
  let samples = 0;
  for (const n of sample.nodes) {
    if (!n.hitCount) continue;
    const f = n.callFrame;
    const where = location(f.url, f.lineNumber, f.columnNumber);
    const key = where
      ? where.label.split(":")[0]
      : f.url
        ? "unmapped"
        : f.functionName.startsWith("(")
          ? f.functionName
          : "native";
    files[key] = (files[key] ?? 0) + n.hitCount;
    samples += n.hitCount;
  }
  const ms = {};
  for (const [name, value] of events) ms[name] = (ms[name] ?? 0) + value;
  checkpoint({
    phase: "CDP",
    samples,
    top: Object.fromEntries(
      Object.entries(files)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20),
    ),
    traceMs: Object.fromEntries(
      Object.entries(ms).map(([k, v]) => [k, round(v / 1000)]),
    ),
  });
}

async function snapshot(cdp) {
  const file = output + ".heapsnapshot";
  writeFileSync(file, "", { mode: 0o600 });
  const collect = ({ chunk }) => appendFileSync(file, chunk);
  cdp.on("HeapProfiler.addHeapSnapshotChunk", collect);
  try {
    await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
    const { snapshot, nodes, strings } = JSON.parse(readFileSync(file, "utf8"));
    const { node_fields: keys, node_types: types } = snapshot.meta;
    const stats = {
      heapNodes: snapshot.node_count,
      detachedNative: 0,
      domNative: 0,
      stringsKiB: 0,
      yamlStrings: 0,
      aceTrees: 0,
      swaggerTrees: 0,
      nativeDocuments: 0,
    };
    for (let i = 0; i < nodes.length; i += keys.length) {
      const type = types[0][nodes[i]],
        name = strings[nodes[i + keys.indexOf("name")]];
      if (type === "native") {
        if (nodes[i + keys.indexOf("detachedness")] === 2)
          stats.detachedNative++;
        if (name.startsWith("<")) stats.domNative++;
        if (name.includes("ace_editor")) stats.aceTrees++;
        if (name.includes("swagger-preview__host")) stats.swaggerTrees++;
        if (name.includes("HTMLDocument")) stats.nativeDocuments++;
      }
      if (type === "string") {
        stats.stringsKiB += nodes[i + keys.indexOf("self_size")] / 1024;
        if (name.includes("x-end: intact") && name.length > 10000)
          stats.yamlStrings++;
      }
    }
    stats.stringsKiB = Math.round(stats.stringsKiB);
    return stats;
  } finally {
    cdp.off("HeapProfiler.addHeapSnapshotChunk", collect);
    unlinkSync(file);
  }
}
async function memory(project, s, label) {
  const { page, cdp } = s;
  await cdp.send("HeapProfiler.enable");
  const projects = [project];
  for (let i = 1; i < 4; i++)
    projects.push(
      await admission(
        fixture(Number(parameters[1] ?? 1000), "3.1.0").replace(
          "title: Catalog",
          "title: Project " + label + i,
        ),
        {},
      ),
    );
  const list = page.locator(".projects-list__card");
  await page.goto(origin + "/workspace/projects");
  await list.first().waitFor();
  async function inspect(cycle) {
    // Let deferred saves and route timers finish before sampling the live SPA.
    await delay(1200);
    const info = async () =>
      round((await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576);
    const before = await info();
    await cdp.send("HeapProfiler.collectGarbage");
    await cdp.send("HeapProfiler.collectGarbage");
    const after = await info();
    const counters = await cdp.send("Memory.getDOMCounters");
    checkpoint({
      phase: "heap",
      cycle,
      before,
      after,
      ...counters,
      ...([0, 2, 6, 9, 12, 13].includes(cycle) ? await snapshot(cdp) : {}),
    });
  }
  await inspect(0);
  for (let i = 1; i <= 12; i++) {
    const p = projects[i <= 6 ? 0 : 1 + ((i - 7) % 3)];
    const target = await json("/projects/" + p.id);
    const card = list.filter({ hasText: target.title });
    await card.first().click();
    if (!page.url().endsWith("/modeling"))
      await page.locator("a.apiora-step-nav-link:has-text('Modeling')").click();
    await page.locator(model).first().waitFor();
    await ready(page);
    if (parameters[2] === "tabs") {
      await button(page, "Linter").click();
      await page.locator("app-swagger-preview").waitFor({ state: "detached" });
      await button(page, "Swagger UI").click();
      await ready(page);
    }
    await page
      .locator(model)
      .filter({ hasText: /^\s*Customer\s*$/ })
      .first()
      .click();
    const input = page.locator("input.field-row__name").first();
    const saved = page.waitForResponse(
      (r) => r.request().method() === "PUT" && r.url().endsWith("/spec"),
    );
    await input.fill("entry" + i);
    await page.keyboard.press("Tab");
    assert((await saved).ok());
    await button(page, "Code Editor").click();
    await page.locator(".ace_line").first().waitFor();
    await page.locator('a[href="/workspace/projects"]').first().click();
    await list.first().waitFor();
    await inspect(i);
  }
  await delay(8000);
  await inspect(13);
}

// The same local registration path as scripts/k6/run-local.mts. Only the test catalogue is written.
async function provision(
  name = ruleName,
  slug = "audit-local-business",
  bundle,
) {
  assert.match(state.bucket, /^modeling-review-[a-f0-9]{32}$/);
  if (
    (await json("/rulesets")).items.some(
      (x) => x.name === name && x.activeVersionId,
    )
  )
    return;
  const base = resolve(import.meta.dirname, "../apps/backend");
  const env = backend("dotenv").parse(readFileSync(base + "/.env"));
  Object.assign(
    env,
    backend("dotenv").parse(readFileSync(base + "/.env.secrets")),
    process.env,
  );
  const endpoint = env.APIORA_S3_ENDPOINT || "http://localhost:8333";
  assert(["127.0.0.1", "localhost"].includes(new URL(endpoint).hostname));
  const { S3Client } = backend("@aws-sdk/client-s3");
  const client = new S3Client({
    endpoint,
    region: env.APIORA_S3_REGION || "us-east-1",
    forcePathStyle: true,
    credentials: {
      accessKeyId: env.APIORA_S3_ACCESS_KEY_ID || "test",
      secretAccessKey: env.APIORA_S3_SECRET_ACCESS_KEY || "test",
    },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  try {
    const { prepareRulesetBundle } = backend("@apiora/oas-spectral");
    const prepared =
      bundle ??
      (await prepareRulesetBundle(
        resolve(base, "../../packages/oas-spectral"),
        "fixtures/business-bpce/ruleset.yaml",
      ));
    const { S3RulesetBundleAdapter } = backend(
      base + "/dist/src/infrastructure/storage/s3-ruleset-bundle.adapter.js",
    );
    const { RulesetVersionAdapter } = backend(
      base + "/dist/src/infrastructure/database/ruleset-version.adapter.js",
    );
    const adapter = new S3RulesetBundleAdapter(client, state.bucket);
    const reference = await adapter.put(prepared.bytes, prepared.hash);
    const id = randomUUID();
    await db.query(
      "INSERT INTO rulesets(id,name,slug,source,is_platform_default,storage_key) VALUES ($1,$2,$3,'builtin',false,'unused-benchmark-source')",
      [id, name, slug],
    );
    const versions = new RulesetVersionAdapter(
      backend("drizzle-orm/node-postgres").drizzle(db),
      state.engineId,
    );
    const version = await versions.register({
      rulesetId: id,
      bundleHash: prepared.hash,
      reference,
      commitSha: null,
    });
    await adapter.read(version);
    await versions.promote(id, version.id);
  } finally {
    client.destroy();
  }
}
async function business(project, s) {
  const { id, lint } = project,
    { page } = s;
  await open(page, id);
  await ready(page);
  await button(page, "Linter").first().click();
  await page
    .locator("app-project-linter-panel apiora-problem-item")
    .first()
    .waitFor();
  const picker = page.locator(
    "app-project-linter-panel .project-ruleset-picker__trigger",
  );
  await picker.click();
  const choice = page.locator('[role="option"]').filter({ hasText: ruleName });
  await choice.waitFor();
  const t = performance.now();
  await choice.click();
  const result = await published(id, lint.publicationId);
  const row = {
    phase: "switch",
    ms: round(performance.now() - t),
    diagnostics: result.total,
    changed: result.rulesetId !== lint.rulesetId,
  };
  assert(row.changed);
  assert.equal(
    result.rulesetId,
    (await json("/rulesets")).items.find((x) => x.name === ruleName).id,
  );
  const old = await api(
    "/projects/" + id + "/lint/diagnostics?publicationId=" + lint.publicationId,
  );
  row.oldPage = old.status;
  assert.equal(old.status, 409);
  const more = page.locator(".project-linter-panel__list");
  const items = page.locator("app-project-linter-panel apiora-problem-item");
  await expect(picker).toContainText(ruleName);
  await items.first().waitFor();
  row.pageCost = [];
  while ((await items.count()) < Math.min(200, result.total)) {
    const n = await items.count();
    const stats = await measure(s, async () => {
      await more.evaluate((e) => (e.scrollTop = e.scrollHeight));
      await expect.poll(() => items.count()).toBeGreaterThan(n);
    });
    row.pageCost.push([
      await items.count(),
      stats.ms,
      stats.dom,
      stats.blocking,
    ]);
  }
  Object.assign(row, await trace(id));
  checkpoint(row);
}
async function transfer(project, s) {
  const { page } = s;
  await open(page, project.id);
  await ready(page);
  await button(page, "Code Editor").click();
  await page.locator(".ace_line").first().waitFor();
  const text = await page.evaluate(() =>
    window.ace.edit(document.querySelector(".ace_editor")).getValue(),
  );
  const graph = load(text, { schema: CORE_SCHEMA });
  const clone = await page.evaluate(
    ({ graph, text }) => {
      const data = new TextEncoder().encode(text);
      const a = [];
      for (let i = 0; i < 11; i++) {
        const start = performance.now();
        structuredClone(graph);
        const copy = performance.now();
        structuredClone(text);
        const str = performance.now();
        const buffer = data.slice().buffer;
        const move = performance.now();
        structuredClone(buffer, { transfer: [buffer] });
        a.push([
          copy - start,
          str - copy,
          move - str,
          performance.now() - move,
        ]);
      }
      return a.slice(1).map((row) => row.map((v) => Math.round(v * 100) / 100));
    },
    { text, graph },
  );
  checkpoint({ phase: "clone", clone });
  for (let i = 0; i < 3; i++) {
    // Keep the full paste inside admission even at exactly 20,000 lines.
    const input = text.replace(/^# catalog notes$/m, "x-round: " + i);
    assert.notEqual(input, text);
    assert.equal(input.split("\n").length, text.split("\n").length);
    const ace = await measure(s, () =>
      page.evaluate((v) => {
        const e = window.ace.edit(document.querySelector(".ace_editor"));
        e.selectAll();
        e.onPaste(v);
      }, input),
    );
    const content = await page.evaluate(() =>
      window.ace.edit(document.querySelector(".ace_editor")).getValue(),
    );
    assert.equal(content.trim(), input.trim());
    await expect
      .poll(
        async () =>
          (await json("/projects/" + project.id + "/spec")).content.includes(
            "x-round: " + i,
          ),
        { timeout: 15000 },
      )
      .toBe(true);
    checkpoint({ phase: "acePaste", stats: ace });
  }
}

// A second isolated workspace allows an identical project identity on reimport.
async function destinationToken() {
  const id = randomUUID();
  const email = id + "@example.test";
  const password = randomUUID();
  const hash = await backend("bcrypt").hash(password, 10);
  await db.query(
    "INSERT INTO workspaces (id,name,slug,email,password_hash) VALUES ($1,$2,$3,$4,$5)",
    [id, "Round trip", "round-trip-" + id, email, hash],
  );
  const login = await api("/auth/login", "POST", { email, password });
  assert(login.ok);
  const { token } = await login.json();
  assert(token);
  return token;
}

async function importFile(page, name, source) {
  await page.goto(origin + "/workspace/projects");
  await button(page, "New project").first().click();
  await button(page, "Import").first().click();
  await page.locator(".openapi-import-modal__file-input").setInputFiles({
    name,
    mimeType: "application/yaml",
    buffer: Buffer.from(source),
  });
  await page
    .locator(".openapi-import-modal__filename")
    .filter({ hasText: name })
    .waitFor();
  const submit = button(page, "Open in OAS Edit");
  await expect(submit).toBeEnabled();
  const pending = page.waitForResponse((r) =>
    r.url().endsWith("/projects/import"),
  );
  await submit.click();
  const response = await pending;
  assert.equal(response.status(), 201);
  return response;
}

async function boundary(label) {
  const { countOpenApiContentLines } = backend("@apiora/contracts");
  const s = await session(),
    { page, context } = s;
  try {
    const source = fixture(20000, "3.1.0").replace(
      "title: Catalog",
      "title: UI " + label,
    );
    const response = await importFile(page, "library.yaml", source);
    const { id } = await response.json();
    await page.locator("#api-title").waitFor();
    const original = await published(id);
    const row = {
      phase: "boundary",
      imported: response.status(),
      initial: original.total,
    };
    const spec = "/projects/" + id + "/spec";
    row.exact = (await json(spec)).content === source;
    row.infoToModeling = await measure(s, async () => {
      await page.locator("a.apiora-step-nav-link:has-text('Modeling')").click();
      await page.locator(model).first().waitFor();
    });
    await ready(page);
    await selectCustomer(page);
    const put = () =>
      page.waitForResponse(
        (r) => r.request().method() === "PUT" && r.url().endsWith("/spec"),
      );
    const first = put();
    await page.locator(field).fill("customerName");
    await page.keyboard.press("Tab");
    assert((await first).ok());
    const firstSpec = await json(spec);
    row.firstLines = countOpenApiContentLines(firstSpec.content);
    const second = put();
    await page
      .locator('input.field-row__name[title="customerName"]')
      .fill("finalName");
    await page.keyboard.press("Tab");
    assert((await second).ok());
    const current = await json(spec);
    const summary = await published(id, original.publicationId);
    row.revisionDelta =
      Number(current.specRevision) - Number(firstSpec.specRevision);
    const live = (
      await db.query(
        "SELECT published_generation=requested_generation AND published_job_id=requested_job_id AND published_spec_revision=p.spec_revision AS current FROM project_lint_state s JOIN projects p ON p.id=s.project_id WHERE p.id=$1",
        [id],
      )
    ).rows[0];
    row.current = live.current && !summary.stale;
    assert(row.current);
    const text = await download(page);
    row.savedLines = countOpenApiContentLines(current.content);
    row.exportLines = countOpenApiContentLines(text);
    const expected = load(source, { schema: CORE_SCHEMA });
    const props = expected.components.schemas.Customer.properties;
    props.finalName = props.name;
    delete props.name;
    assert.deepEqual(load(text, { schema: CORE_SCHEMA }), expected);
    await open(page, id);
    assert.deepEqual(
      load(await download(page), { schema: CORE_SCHEMA }),
      expected,
    );
    row.reopened = true;
    row.trailingLF = text.endsWith("\n");
    row.sameAsSaved = text === current.content;
    assert(row.sameAsSaved);
    assert.equal(row.savedLines, 20000);
    assert.equal(row.exportLines, 20000);
    const token = await destinationToken();
    const target = await session(token);
    try {
      const imported = await importFile(target.page, "exported.yaml", text);
      row.reimportApi = imported.status();

      const copy = await imported.json();
      assert.notEqual(copy.id, id);
      const readback = await api(
        "/projects/" + copy.id + "/spec",
        "GET",
        undefined,
        { authorization: "Bearer " + token },
      );
      assert(readback.ok);
      assert.equal((await readback.json()).content, text);
    } finally {
      await target.context.close();
    }
    const statuses = await db.query(
      "SELECT status FROM lint_jobs WHERE project_id=$1 ORDER BY created_at",
      [id],
    );
    row.statuses = statuses.rows.map((r) => r.status);
    Object.assign(row, await trace(id));
    checkpoint(row);
  } finally {
    await context.close();
  }
}

async function measureStartup(session, action) {
  const { cdp } = session;
  let evaluation = 0;
  const collect = ({ value }) => {
    for (const event of value) {
      if (
        event.name === "EvaluateScript" ||
        event.name === "v8.evaluateModule"
      ) {
        evaluation += event.dur ?? 0;
      }
    }
  };
  cdp.on("Tracing.dataCollected", collect);
  await cdp.send("Tracing.start", { categories: "devtools.timeline" });
  try {
    const data = await measure(session, action);
    const complete = once(cdp, "Tracing.tracingComplete");
    await cdp.send("Tracing.end");
    await complete;
    assert(evaluation > 0, "Missing Chromium script evaluation events");
    data.evaluation = round(evaluation / 1000);
    data.transfer = await transferred(session.page);
    return data;
  } finally {
    cdp.off("Tracing.dataCollected", collect);
  }
}

async function bundleBench() {
  const [linesArg, version, repetitions, candidate] = parameters;
  const lines = Number(linesArg);
  const count = Number(repetitions);
  assert(Number.isInteger(count) && count > 0);
  const source = fixture(lines, version);
  const row = { lines, version };
  const { id } = await admission(source, row);
  assert(checkImport(row));
  checkpoint(row);
  const variants = candidate ? [build, candidate] : [build];
  for (let i = 0; i < count; i++) {
    for (const variant of i % 2 ? [...variants].reverse() : variants) {
      root = resolve(variant, "browser");
      assets.clear();
      const s = await session();
      const { page, context } = s;
      const data = { sample: i, lines, version, variant: basename(variant) };
      try {
        await page.addInitScript((modelSelector) => {
          performance.setResourceTimingBufferSize(1000);
          if (!location.pathname.endsWith("/modeling")) return;
          const marks = (window.bundleMarks = {});
          const afterPaint = (key, start = 0) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() => {
                marks[key] = performance.now() - start;
              }),
            );
          new MutationObserver((_, observer) => {
            const operation = document.querySelector(
              ".swagger-preview__host .opblock-summary-control",
            );
            if (
              !operation ||
              operation.disabled ||
              !document.querySelector(modelSelector)
            )
              return;
            marks.ready = performance.now();
            afterPaint("projectPaint");
            observer.disconnect();
          }).observe(document, { childList: true, subtree: true });
          document.addEventListener(
            "click",
            () => {
              const start = performance.now();
              new MutationObserver((_, observer) => {
                if (!document.querySelector(".ace_text-layer .ace_line"))
                  return;
                afterPaint("acePaint", start);
                observer.disconnect();
              }).observe(document, { childList: true, subtree: true });
            },
            { once: true, capture: true },
          );
        }, model);
        for (const phase of ["cold", "warm"]) {
          data[phase] = await measureStartup(s, async () => {
            await page.goto(origin + "/workspace/projects", {
              waitUntil: "domcontentloaded",
            });
            await page
              .locator(".projects-list__card")
              .filter({ hasText: "Catalog " + version + " models " + lines })
              .first()
              .waitFor();
          });
        }
        for (const phase of ["first", "repeat"]) {
          const preview = page
            .locator(".swagger-preview__host .opblock-summary-control")
            .first();
          data[phase] = await measure(s, async () => {
            await open(page, id);
            await expect(preview).toBeVisible();
            await expect(preview).toBeEnabled();
          });
          const project = data[phase];
          project.transfer = await transferred(page);
          project.ace = await measure(s, async () => {
            await button(page, "Code Editor").click();
            await page.locator(".ace_editor").first().waitFor();
            await page.waitForFunction(
              () =>
                window.ace
                  .edit(document.querySelector(".ace_editor"))
                  .session.getMode().$id === "ace/mode/yaml",
            );
          });
          assert.equal(
            await page
              .locator(".ace_editor")
              .first()
              .evaluate((e) => window.ace.edit(e).getValue()),
            source,
          );
          project.ace.transfer = (await transferred(page)) - project.transfer;
          await page.waitForFunction(() => window.bundleMarks.acePaint > 0);
          const marks = await page.evaluate(() => window.bundleMarks);
          assert(marks.projectPaint >= marks.ready && marks.ready > 0);
          Object.assign(project, marks);
        }
        checkpoint(data);
      } finally {
        await context.close();
      }
    }
  }
  assert.equal(results.rows.length, count * variants.length + 1);
}

function transferred(page) {
  return page.evaluate(() =>
    ["navigation", "resource"]
      .flatMap((type) => performance.getEntriesByType(type))
      .reduce((sum, entry) => sum + entry.transferSize, 0),
  );
}

async function swaggerBench() {
  const [linesArg, version, repetitions] = parameters;
  const lines = Number(linesArg),
    count = Number(repetitions);
  assert(Number.isInteger(count) && count > 0);
  const source = fixture(lines, version)
    .replace(
      "      responses:",
      "      summary: Original operation\n      responses:",
    )
    .replace(/\n# catalog notes/, "");
  const row = { lines, version };
  const project = await admission(source, row);
  assert(checkImport(row));
  const { id } = project;
  checkpoint(row);
  const variants = parameters[3] ? [build, parameters[3]] : [build];
  for (let i = 0; i < count; i++)
    for (const variant of i % 2 ? [...variants].reverse() : variants) {
      root = resolve(variant, "browser");
      assets.clear();
      const s = await session();
      const { page, context, cdp } = s;
      const host = page.locator(".swagger-preview__host");
      const usable = async (text) => {
        await page.waitForFunction(
          (expected) =>
            document
              .querySelector(
                ".swagger-preview__host .opblock-summary-description",
              )
              ?.textContent?.trim() === expected &&
            !document.querySelector(".swagger-preview__freeze.is-active"),
          text,
        );
        await page
          .locator(".swagger-preview__freeze.is-active")
          .waitFor({ state: "detached" });
        await expect(host.locator(".opblock-summary-control")).toBeEnabled();
      };
      await page.addInitScript(() => {
        const marks = (window.swaggerMarks = {
          mounts: 0,
          updates: 0,
          destructions: 0,
          readyAt: 0,
          createdAt: 0,
        });
        new MutationObserver((records) => {
          for (const record of records) {
            if (
              record.target.classList?.contains("swagger-preview__host") &&
              record.addedNodes.length
            )
              marks.mounts++;
            if (
              record.target.classList?.contains("swagger-preview__freeze") &&
              record.addedNodes.length
            )
              marks.updates++;
            for (const node of record.removedNodes)
              if (node.nodeName === "APP-SWAGGER-PREVIEW") marks.destructions++;
          }
          if (!marks.createdAt && document.querySelector("app-swagger-preview"))
            marks.createdAt = performance.now();
          if (
            !marks.readyAt &&
            document.querySelector(
              ".swagger-preview__host .opblock-summary-control",
            )
          )
            marks.readyAt = performance.now();
        }).observe(document, { subtree: true, childList: true });
      });
      const stats = async () =>
        page.evaluate(() => ({
          marks: window.swaggerMarks,
          dom: document
            .querySelector(".swagger-preview__host")
            ?.getElementsByTagName("*").length,
        }));
      try {
        const data = { sample: i, lines, version, variant: basename(variant) };
        for (const phase of ["cold", "warm"]) {
          data[phase] = await measure(s, async () => {
            await open(page, id);
            await usable("Original operation");
          });
          data[phase].preview = await stats();
        }
        await button(page, "Code Editor").click();
        const ace = page.locator(".ace_editor").first();
        await ace.waitFor();
        const original = await ace.evaluate((e) =>
          window.ace.edit(e).getValue(),
        );
        assert.equal(original, source);
        for (const [phase, text] of [
          ["edit", "Edited operation"],
          ["restore", "Original operation"],
        ]) {
          const yaml = original.replace("Original operation", text);
          const saved = page.waitForResponse(
            (r) => r.request().method() === "PUT" && r.url().endsWith("/spec"),
          );
          saved.catch(() => {});
          data[phase] = await measure(s, async () => {
            await ace.evaluate(
              (e, value) => window.ace.edit(e).setValue(value, -1),
              yaml,
            );
            await usable(text);
          });
          const reply = await saved;
          assert.equal(reply.status(), 200);
          const persisted = (await json("/projects/" + id + "/spec")).content;
          assert.equal(persisted, reply.request().postDataJSON().content);
          assert.equal(
            frontend("@apiora/studio-spec").stripApioraStudioExtensionsFromYaml(
              persisted,
            ),
            yaml,
          );
          data[phase].preview = await stats();
        }
        await button(page, "Linter").click();
        await host.waitFor({ state: "detached" });
        await button(page, "Swagger UI").click();
        await usable("Original operation");
        await paint(page);
        data.final = await stats();
        assert.equal(data.final.marks.mounts, 2);
        assert.equal(data.final.marks.updates, 2);
        assert.equal(data.final.marks.destructions, 1);
        data.puts = s.traffic.filter(
          (r) => r.method === "PUT" && r.path.endsWith("/spec"),
        ).length;
        assert.equal(data.puts, 2);
        await cdp.send("HeapProfiler.collectGarbage");
        data.retained = (await metric(cdp)).JSHeapUsedSize;
        data.counters = await cdp.send("Memory.getDOMCounters");
        checkpoint(data);
      } finally {
        await context.close();
      }
    }
  assert.equal(results.rows.length, count * variants.length + 1);
}
try {
  if (mode === "metadata") {
    const { checkMetadataBoundary, checkSharedAnchor } =
      await import("./metadata-boundary.mjs");
    await checkMetadataBoundary({
      admission,
      session,
      measure,
      open,
      button,
      checkpoint,
      db,
      published,
      json,
      download,
      expect,
    });
    await checkSharedAnchor({
      admission,
      session,
      button,
      json,
      published,
      checkpoint,
      origin,
    });
  } else if (mode === "bundle") await bundleBench();
  else if (mode === "swagger") await swaggerBench();
  else if (mode === "gate") {
    const { runGate } = await import("./functional-regression.mjs");
    await runGate({
      origin,
      session,
      expect,
      json,
      api,
      published,
      download,
      checkpoint,
      provision,
      digest,
      state,
      db,
      bundles: parameters[0],
      parse: frontend("yaml").parse,
    });
    assert.equal(results.rows.length, 20);
    assert.equal(new Set(results.rows.map((row) => row.phase)).size, 20);
    assert(results.rows.every((row) => row.status === "passed"));
    assert.equal(results.errors + results.blocked, 0);
  } else if (mode === "cycle") {
    for (const param of parameters) {
      const [n, version = "3.0.3", shape = "models"] = param.split(":");
      const row = { lines: Number(n), version, shape };
      try {
        await cycle(fixture(row.lines, version, shape), row);
      } catch (error) {
        row.failure = error.name;
        process.exitCode = 1;
        console.error(row.at ?? "admission", row.failure);
      }
      checkpoint(row);
    }
    checkCycles(results, parameters);
  } else await special();
  assert.equal(results.errors + results.blocked, 0);
} finally {
  await browser.close();
  await db.end();
  server.closeAllConnections();
  server.close();
}
