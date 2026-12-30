import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const frontend = createRequire(resolve("apps/frontend/package.json"));
const { chromium, expect } = frontend("@playwright/test");
const { parse } = frontend("yaml");
const { loadProjectSpecState, buildProjectPersistedYaml } = frontend(
  "@apiora/studio-spec",
);
const { isOpenApiStudioContentTooLarge } = frontend("@apiora/contracts");
const [statePath, port, profile, privateDir] = process.argv.slice(2);
const state = JSON.parse(readFileSync(statePath, "utf8"));
assert.equal(state.api, "http://127.0.0.1:3107");
assert.match(state.dbName, /^modeling_review_[a-f0-9]{32}$/);
assert.match(port, /^\d+$/);
const backend = createRequire(resolve("apps/backend/package.json"));
const db = new URL(state.databaseUrl);
assert.ok(
  ["localhost", "127.0.0.1"].includes(db.hostname) &&
    db.pathname === "/" + state.dbName,
);
const pool = new (backend("pg").Pool)({ connectionString: state.databaseUrl });
const title = "Intent " + randomUUID();
function fixture(version, count) {
  const legacy = version === "2.0";
  const root = legacy ? "definitions" : "components/schemas";
  const schemas = {},
    paths = {};
  for (let i = 0; i < count; i++) {
    const schema = { $ref: "#/" + root + "/Item" + i };
    schemas["Item" + i] = {
      type: "object",
      description: "Record " + i,
      properties: { id: { type: "integer" }, label: { type: "string" } },
    };
    const response = {
      description: "Found",
      ...(legacy
        ? { schema }
        : { content: { "application/json": { schema } } }),
    };
    paths["/items/" + i] = {
      get: {
        operationId: "read" + i,
        summary: "Read " + i,
        description: "Fetch " + i,
        tags: ["Items"],
        parameters: [
          {
            name: "filter",
            in: "query",
            ...(legacy ? { type: "string" } : { schema: { type: "string" } }),
          },
        ],
        responses: { 200: response, 404: { description: "Missing" } },
      },
    };
  }
  const security = { key: { type: "apiKey", in: "header", name: "X-Token" } };
  const doc = {
    ...(legacy ? { swagger: version } : { openapi: version }),
    info: { title, version: "1.0.0", description: "Original\n" },
    tags: [{ name: "Items" }, { name: "Unused" }],
    paths,
    ...(legacy
      ? { definitions: schemas, securityDefinitions: security }
      : { components: { schemas, securitySchemes: security } }),
  };
  return frontend("yaml").stringify(doc, {
    aliasDuplicateObjects: false,
    lineWidth: 0,
  });
}
const small = fixture("3.1.0", 4),
  large = fixture("3.1.0", 360);
const { info, snapshots } = loadProjectSpecState(small);
snapshots.endpoints.endpoints[0].errors.schemaRef =
  "#/components/schemas/Item0";
const complete = buildProjectPersistedYaml(info, snapshots);
assert.equal(complete.match(/^x-apiora-/gm)?.length, 5);
const needs = 'x-apiora-needs:\n  apioraNeedsVersion: 1\n  whos: "abc"\n';
const partial = small + needs.replace('"abc"', '"old"');
const exactLines = large + "#\n".repeat(20000 - large.split("\n").length + 1);
const exactUnits = large + "#" + "x".repeat(500000 - large.length - 2) + "\n";
const cases = [];
function add(name, source, action = "whos") {
  assert(!isOpenApiStudioContentTooLarge(source));
  cases.push({ name, source, action });
}
const fields = ["operationId", "parameter", "response", "error"];
if (profile === "operations" || profile === "pet-operations") {
  for (const revision of profile === "operations" ? [0] : [1, 8]) {
    const source = revision
      ? readFileSync(resolve(privateDir, "r" + revision + ".yaml"), "utf8")
      : large;
    if (revision) assert.equal(source.length, 304805);
    for (const field of fields)
      add("operations-" + revision + "-" + field, source, "endpoints");
  }
} else if (profile === "private") {
  for (const rev of [1, 8]) {
    const source = readFileSync(
      resolve(privateDir, "r" + rev + ".yaml"),
      "utf8",
    );
    assert.equal(source.length, 304805);
    for (const action of [
      "whos",
      "info",
      "paths",
      "modeling",
      "security",
      "endpoints",
      "ace",
    ])
      add("r" + rev, source, action);
  }
} else if (profile === "matrix") {
  for (const [name, source] of Object.entries({
    swagger: fixture("2.0", 75),
    oas30: fixture("3.0.3", 90),
    large,
    partial,
    complete,
    exactLines,
    exactUnits,
  }))
    for (const action of [
      "whos",
      "info",
      "paths",
      "modeling",
      "security",
      "endpoints",
      "ace",
    ])
      add(name, source, action);
} else if (profile === "edges") {
  const unquoted = large + needs.replace('"abc"', "old");
  add(
    "plain-at-limit",
    unquoted + "#" + "x".repeat(500000 - unquoted.length - 2) + "\n",
  );
  add("terminal-newline", large.slice(0, -1));
} else if (profile === "conflict") {
  add("independent-writer", small);
} else if (profile === "race") {
  add("delayed", small);
} else if (profile === "core") {
  add("large", large);
  add("public", small);
  add("tags", small, "info");
  add("references", complete);
  add("recovery", exactLines);
} else throw Error("Explicit profile required");
async function api(path, method = "GET", body, etag) {
  const res = await fetch(state.api + "/v1/projects/" + path, {
    method,
    headers: {
      authorization: "Bearer " + state.token,
      "content-type": "application/json",
      ...(etag ? { "If-Match": etag } : {}),
    },
    body: body && JSON.stringify(body),
  });
  assert.ok(res.ok, "API " + method + " " + res.status);
  return res.json();
}
// Provision the existing volume specs with independent, published projects.
async function prepareVolumeSessions(path) {
  const sessions = {};
  for (const [label, source] of Object.entries({ small, large })) {
    const { id } = await api("import", "POST", {
      content: source.replace(title, title + " " + label),
    });
    await expect
      .poll(() => api(id + "/lint"), { timeout: 60000 })
      .toMatchObject({
        status: "succeeded",
        quality: "complete",
        stale: false,
      });
    const { total } = await api(id + "/lint");
    assert.ok(label === "small" ? total > 0 && total <= 20 : total > 20);
    sessions[label] = { baseUrl: state.api, token: state.token, projectId: id };
  }
  writeFileSync(path, JSON.stringify(sessions), { mode: 0o600, flag: "wx" });
}

// Count parser and serializer entries, not internal AST visits.
function countCalls(code) {
  return code.replace(
    /function (parseDocument|parseAllDocuments|stringifyDocument|dump|load)\d*\([^)]*\)\s*\{/g,
    (match, key) =>
      match + "if(globalThis.yamlCalls)globalThis.yamlCalls." + key + "++;",
  );
}
const required = {
  core: 5,
  private: 14,
  operations: 4,
  "pet-operations": 8,
  matrix: 49,
  conflict: 1,
  race: 1,
  edges: 2,
};
assert.equal(cases.length, required[profile]);
const browser = await chromium.launch();
let failed = 0;
try {
  if (profile === "core" && process.env.BENCHMARK_SESSIONS)
    await prepareVolumeSessions(process.env.BENCHMARK_SESSIONS);
  const existing = await pool.query(
    "select id from projects where workspace_id=$1 and title=$2",
    [state.workspaceId, parse(cases[0].source).info.title],
  );
  const { id } =
    existing.rows[0] ??
    (await api("import", "POST", { content: cases[0].source }));
  const spec = () => api(id + "/spec");
  const jobs = async () =>
    Number(
      (
        await pool.query(
          "select count(*) n from lint_jobs where project_id=$1",
          [id],
        )
      ).rows[0].n,
    );
  for (const { name, source, action } of cases) {
    const field = name.startsWith("operations-")
      ? name.split("-").at(-1)
      : undefined;
    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 950 },
    });
    try {
      let head = await spec();
      if (head.content !== source)
        await api(
          id + "/spec",
          "PUT",
          { content: source, saveRequestId: randomUUID() },
          head.etag,
        );
      head = await spec();
      assert.ok(head.content === source, "Fixture setup");
      for (let i = 0; i < 180; i++) {
        const q = await pool.query(
          "select 1 from ruleset_promotions where target_project_id=$1 and completed_at is null",
          [id],
        );
        if (!q.rowCount) break;
        if (i === 179) throw Error("Pending promotion");
        await new Promise((r) => setTimeout(r, 500));
      }
      const page = await ctx.newPage(),
        puts = [],
        dialogs = [],
        errors = [];
      page.on("pageerror", (e) => {
        errors.push(e.name);
        console.error(e.message.slice(0, 90));
      });
      page.setDefaultTimeout(15000);
      page.on("dialog", (d) => dialogs.push(d.type()));
      await ctx.addInitScript(
        (token) => sessionStorage.setItem("apiora.workspace.token", token),
        state.token,
      );
      const gate = Promise.withResolvers();
      const independent = "# REST edit\n" + source;
      let advanced = false;
      await ctx.route("http://localhost:3000/**", async (route) => {
        const req = route.request(),
          u = new URL(req.url()),
          put = req.method() === "PUT" && u.pathname.endsWith("/spec");
        if (put && profile === "conflict" && !advanced) {
          advanced = true;
          await api(
            id + "/spec",
            "PUT",
            { content: independent, saveRequestId: randomUUID() },
            head.etag,
          );
        }
        const response = await route.fetch({
          url: state.api + u.pathname + u.search,
        });
        if (put)
          puts.push({
            source: req.postDataJSON().content,
            time: performance.now(),
            status: response.status(),
          });
        if (put && profile === "race" && puts.length === 1) await gate.promise;
        await route.fulfill({ response });
      });
      await ctx.route(
        /^http:\/\/127\.0\.0\.1:\d+\/.*\/(?:js-)?yaml\.js(?:\?.*)?$/,
        async (route) => {
          const response = await route.fetch();
          await route.fulfill({
            response,
            body: countCalls(await response.text()),
          });
        },
      );
      const step = ["whos", "ace"].includes(action) ? "needs" : action;
      await page.goto(
        "http://127.0.0.1:" + port + "/workspace/projects/" + id + "/" + step,
      );
      await page.waitForFunction(() => {
        const el = document.querySelector(
          "app-project-" + location.pathname.split("/").pop() + "-page",
        );
        return el && !window.ng.getComponent(el).loading();
      });
      await page.waitForTimeout(350);
      const cdp = await ctx.newCDPSession(page);
      const heap = async () =>
        Math.round((await cdp.send("Runtime.getHeapUsage")).usedSize / 1024);
      const n = await jobs(),
        prior = await heap();
      const tracePath = resolve(state.directory, "trace.jsonl");
      const traceOffset = readFileSync(tracePath, "utf8").length;
      await page.evaluate((action) => {
        const h = (window.host = window.ng.getComponent(
          document.querySelector(
            "app-project-" + location.pathname.split("/").pop() + "-page",
          ),
        ));
        window.selection =
          action === "modeling"
            ? h.models()[0].name
            : action === "security"
              ? h.securityForm().schemes.find((s) => s.type === "api-key").name
              : action === "paths"
                ? h.readPathRows()[0]
                : action === "endpoints"
                  ? h.endpointsDoc().endpoints[0]
                  : null;
        const service = h.projectsService,
          save = service.saveSpec;
        window.yamlCalls = {
          parseDocument: 0,
          parseAllDocuments: 0,
          stringifyDocument: 0,
          dump: 0,
          load: 0,
        };
        window.submissions = [];
        window.blocking = 0;
        window.cost = 0;
        window.calls = {};
        service.saveSpec = function (...args) {
          window.submissions.push(args[1]);
          return save.apply(this, args);
        };
        for (const key of [
          "buildCurrentYaml",
          "buildExportYaml",
          "syncSessionFromForm",
          "updateScheme",
          "updateModelDescription",
        ]) {
          const fn = h[key];
          if (!fn) continue;
          h[key] = function (...args) {
            window.calls[key] = (window.calls[key] ?? 0) + 1;
            const t = performance.now();
            try {
              return fn.apply(this, args);
            } finally {
              if (!key.startsWith("build"))
                window.cost += performance.now() - t;
            }
          };
        }
        new PerformanceObserver((list) => {
          for (const t of list.getEntries())
            window.blocking += Math.max(0, t.duration - 50);
        }).observe({ type: "longtask" });
      }, action);
      const start = performance.now();
      if (action === "whos" || action === "info" || action === "paths")
        await page
          .locator(
            '[formcontrolname="' +
              { whos: "whos", info: "description", paths: "action" }[action] +
              '"]',
          )
          .first()
          .fill("abc");
      else if (action === "ace") {
        await page
          .getByRole("button", { name: "Code Editor", exact: true })
          .first()
          .click();
        await page.locator(".ace_line").first().waitFor();
        await page
          .locator(".ace_editor")
          .first()
          .evaluate((el) =>
            window.ace
              .edit(el)
              .session.insert({ row: 0, column: 0 }, "# Review\n"),
          );
      } else
        await page.evaluate(
          ({ action, field }) => {
            const h = window.host;
            if (action === "modeling") {
              h.selectModel(h.models()[0].id);
              h.updateModelDescription("abc");
            }
            if (action === "security") {
              const i = h
                .securityForm()
                .schemes.findIndex((s) => s.type === "api-key");
              if (i < 0) throw Error("Missing scheme");
              h.updateScheme(i, { apiKeyName: "abc" });
              h.schedulePersistFromForm();
            }
            if (action === "endpoints") {
              const ep = h.endpointsDoc().endpoints[0];
              h.selectEndpoint(ep.id);
              const edited = structuredClone(ep);
              if (field === "operationId") edited.operationId = "reviewCatalog";
              else if (field === "parameter")
                edited.params.query.push({
                  name: "reviewFilter",
                  type: "string",
                  required: false,
                  description: "Review",
                });
              else if (field === "response")
                edited.io.outputs.push({
                  httpCode: "202",
                  responseType: "success",
                  modelRef: "",
                });
              else if (field === "error")
                edited.errors.http.push({
                  code: "429",
                  meaning: "Review limit",
                  schemaRef: "",
                });
              else edited.description = "abc";
              h.onEndpointChange(edited);
            }
          },
          { action, field },
        );
      if (profile === "race") {
        try {
          await frontend("@playwright/test")
            .expect.poll(() => puts.length, { timeout: 10000 })
            .toBe(1);
          const firstCommit = await spec();
          assert.ok(firstCommit.content === source + needs, "First commit");
          await page.locator('[formcontrolname="whos"]').first().fill("second");
          await page.waitForFunction(() =>
            window.host.specSession
              .get(window.host.projectId)
              .persistedYaml.includes('whos: "second"'),
          );
          // Separate admission from publication. Let the first job finish while
          // its HTTP acknowledgement is still held and the second edit is local.
          await frontend("@playwright/test")
            .expect.poll(
              async () => {
                const jobs = await pool.query(
                  "select status from lint_jobs where project_id=$1 and spec_revision=$2",
                  [id, firstCommit.specRevision],
                );
                return jobs.rows.map((job) => job.status);
              },
              { timeout: 30000 },
            )
            .toEqual(["succeeded"]);
          assert.equal(puts.length, 1);
        } finally {
          gate.resolve();
        }
        await page.waitForFunction(() =>
          window.host.specSession
            .getAcknowledgedYaml(window.host.projectId)
            ?.includes('whos: "second"'),
        );
      }
      const expectRefusal =
        ["exactLines", "exactUnits", "recovery"].includes(name) &&
        ["whos", "ace"].includes(action);
      // The PUT may still be in flight after the debounce on loaded runners.
      // Observe the response before reading the durable revision and job count.
      if (!expectRefusal) {
        await frontend("@playwright/test")
          .expect.poll(() => puts.length, { timeout: 15000 })
          .toBe(profile === "race" ? 2 : 1);
      }
      // Keep the observation window for unsolicited or duplicate saves.
      await page.waitForTimeout(1800);
      const data = await page.evaluate(() => {
        const h = window.host,
          s = h.specSession,
          e = s.get(h.projectId);
        return {
          selection: window.selection,
          submitted: window.submissions,
          local: s.recoveryDraft?.(h.projectId) ?? e.persistedYaml,
          over: s.hasOversizedDraft(h.projectId),
          cost: window.cost,
          blocking: window.blocking,
          calls: window.calls,
        };
      });
      const measuredHeap = (await heap()) - prior;
      const counters = await page.evaluate(() => window.yamlCalls);
      const candidate =
          action === "ace" ? data.local : (data.submitted.at(-1) ?? data.local),
        stored = await spec(),
        out = await jobs();
      const origin = parse(source),
        target = parse(candidate),
        issues = [];
      const check = (ok, name) => {
        if (!ok) issues.push(name);
      };
      const equal = (a, b) => {
        try {
          assert.deepEqual(a, b);
          return true;
        } catch {
          return false;
        }
      };
      if (profile === "race") {
        const expected = source + needs.replace('"abc"', '"second"');
        check(
          puts.length === 2 &&
            puts[0].source === source + needs &&
            puts[1].source === expected &&
            candidate === expected &&
            stored.content === expected &&
            out === n + 2,
          "serial-ack",
        );
        check(
          (await page
            .locator('[formcontrolname="whos"]')
            .first()
            .inputValue()) === "second",
          "stale-ack",
        );
      } else if (action === "whos") {
        check(target["x-apiora-needs"]?.whos === "abc", "whos");
        check(equal(target.info, origin.info), "description");
        if (name === "references")
          check(
            target["x-apiora-endpoints"].endpoints[0].errors.http[0]
              .schemaRef === "",
            "schemaRef",
          );
        check(
          equal(target["x-apiora-endpoints"], origin["x-apiora-endpoints"]),
          "endpoint-metadata",
        );
        check(
          Object.keys(target).filter(
            (k) =>
              k.startsWith("x-apiora-") &&
              !(k in origin) &&
              k !== "x-apiora-needs",
          ).length === 0,
          "materialization",
        );
        if (name === "plain-at-limit")
          check(
            candidate === source.replace("whos: old", "whos: abc"),
            "avoidable-overflow",
          );
        else if (!origin["x-apiora-needs"])
          check(
            candidate ===
              (source.endsWith("\n") ? source + needs : needs + source),
            "exact-needs",
          );
        else
          check(
            candidate === source.replace(/^(  whos: ).*$/m, '$1"abc"'),
            "exact-whos",
          );
      }
      if (action !== "whos") {
        const expected = structuredClone(origin),
          legacy = !!origin.swagger;
        if (action === "info") expected.info.description = "abc";
        if (action === "modeling")
          (legacy ? expected.definitions : expected.components.schemas)[
            data.selection
          ].description = "abc";
        if (action === "security")
          (legacy
            ? expected.securityDefinitions
            : expected.components.securitySchemes)[data.selection].name = "abc";
        if (action === "ace")
          check(candidate === "# Review\n" + source, "exact-ace");
        if (field) {
          const { path, method } = data.selection;
          const op = expected.paths[path][method.toLowerCase()];
          if (field === "operationId") op.operationId = "reviewCatalog";
          if (field === "parameter")
            (op.parameters ??= []).push({
              name: "reviewFilter",
              in: "query",
              required: false,
              description: "Review",
              schema: { type: "string" },
            });
          if (field === "response")
            op.responses["202"] = { description: "Success response" };
          if (field === "error") {
            const { schemaRef, contentType } = data.selection.errors;
            op.responses["429"] = {
              description: "Review limit",
              ...(schemaRef
                ? {
                    content: { [contentType]: { schema: { $ref: schemaRef } } },
                  }
                : {}),
            };
          }
          const block = target["x-apiora-endpoints"];
          check(block?.endpoints?.length === 1, "private-scope");
          const edited = structuredClone(data.selection);
          if (field === "operationId") edited.operationId = op.operationId;
          if (field === "parameter")
            edited.params.query.push({
              name: "reviewFilter",
              type: "string",
              required: false,
              description: "Review",
            });
          if (field === "response")
            edited.io.outputs.push({
              httpCode: "202",
              responseType: "success",
              modelRef: "",
            });
          if (field === "error")
            edited.errors.http.push({
              code: "429",
              meaning: "Review limit",
              schemaRef: "",
            });
          expected["x-apiora-endpoints"] = {
            apioraEndpointsVersion: 1,
            endpoints: [edited],
          };
          const rows = frontend(
            "@apiora/studio-spec",
          ).parseEndpointsFromOpenApiYaml(candidate).endpoints;
          const originalRows = frontend(
            "@apiora/studio-spec",
          ).parseEndpointsFromOpenApiYaml(source).endpoints;
          check(
            rows.length === originalRows.length &&
              new Set(rows.map((row) => row.id)).size === rows.length,
            "inventory",
          );
          const untouched = (list) =>
            list
              .filter((row) => row.path !== path || row.method !== method)
              .map(({ id, ...rest }) => rest);
          check(
            equal(untouched(rows), untouched(originalRows)),
            "unrelated-operations",
          );
          const row = rows.find((e) => e.path === path && e.method === method);
          check(
            field === "operationId"
              ? row?.operationId === "reviewCatalog"
              : field === "parameter"
                ? row?.params.query.some((p) => p.name === "reviewFilter")
                : field === "response"
                  ? row?.io.outputs.some((o) => o.httpCode === "202")
                  : row?.errors.http.some(
                      (e) => e.code === "429" && e.meaning === "Review limit",
                    ),
            "intent",
          );
        } else if (action === "paths" || action === "endpoints") {
          const { method, path } = data.selection;
          expected.paths[path][method.toLowerCase()][
            action === "paths" ? "summary" : "description"
          ] = "abc";
          const ep = expected["x-apiora-endpoints"]?.endpoints.find(
            (e) => e.path === path && e.method === method,
          );
          if (ep) ep[action === "paths" ? "action" : "description"] = "abc";
        }
        check(equal(expected, target), "scope");
      }
      check(equal(origin.tags, target.tags), "tags");
      check(data.local === candidate, "draft");
      const rejected = isOpenApiStudioContentTooLarge(candidate);
      check(rejected === expectRefusal, "admission");
      check(!dialogs.length, "dialog");
      check(!errors.length, "runtime");
      if (profile === "conflict") {
        check(
          puts.length === 1 &&
            [409, 412].includes(puts[0].status) &&
            stored.content === independent &&
            data.local === source + needs &&
            out === n + 1,
          "conflict",
        );
        check(
          (await page
            .locator('[formcontrolname="whos"]')
            .first()
            .inputValue()) === "abc",
          "recoverable",
        );
      } else if (profile !== "race")
        check(
          rejected
            ? data.over &&
                puts.length === 0 &&
                stored.content === source &&
                head.specRevision === stored.specRevision &&
                n === out
            : puts.length === 1 &&
                puts[0].source === candidate &&
                stored.content === candidate &&
                out === n + 1,
          "persistence",
        );
      if (profile !== "conflict") {
        if (rejected) {
          if (action !== "ace")
            await page
              .getByRole("button", { name: "Code Editor", exact: true })
              .first()
              .click();
          const download = page.getByRole("button", {
            name: "Download unsaved draft",
          });
          if (
            await download
              .first()
              .waitFor({ timeout: 4000 })
              .then(
                () => true,
                () => false,
              )
          ) {
            const [file] = await Promise.all([
              page.waitForEvent("download"),
              download.first().click(),
            ]);
            check(
              readFileSync(await file.path(), "utf8") === candidate,
              "download",
            );
          } else issues.push("missing-download");
        } else {
          const [file] = await Promise.all([
            page.waitForEvent("download"),
            page.evaluate(() => window.host.exportSpec()),
          ]);
          const exported = readFileSync(await file.path(), "utf8");
          check(
            exported ===
              frontend(
                "@apiora/studio-spec",
              ).stripApioraStudioExtensionsFromYaml(candidate),
            "export",
          );
          if (action === "whos")
            check(
              exported ===
                frontend(
                  "@apiora/studio-spec",
                ).stripApioraStudioExtensionsFromYaml(source),
              "visible-whos",
            );
          const dest = step === "needs" ? "paths" : "needs";
          await page
            .locator('a.apiora-step-nav-link[href$="/' + dest + '"]')
            .first()
            .click();
          await page.waitForURL("**/" + dest);
          await page.reload();
          await page.waitForFunction(() => {
            const el = document.querySelector(
              "app-project-" + location.pathname.split("/").pop() + "-page",
            );
            return el && !window.ng.getComponent(el).loading();
          });
          const reopened = await page.evaluate(() => {
            const h = ng.getComponent(
              document.querySelector(
                "app-project-" + location.pathname.split("/").pop() + "-page",
              ),
            );
            return h.specSession.get(h.projectId)?.persistedYaml;
          });
          check(
            reopened === candidate && (await spec()).content === candidate,
            "reopen",
          );
        }
        check(!dialogs.length, "unexpected-dialog");
      }
      let spectral = 0;
      if (out > n) {
        let rows;
        for (let poll = 0; poll < 120; poll++) {
          rows = (
            await pool.query(
              "select j.status,r.content_hash from lint_jobs j join project_spec_revisions r on r.project_id=j.project_id and r.revision=j.spec_revision where j.project_id=$1 and j.spec_revision>$2",
              [id, head.specRevision],
            )
          ).rows;
          if (
            rows.length === out - n &&
            rows.every((row) => row.status === "succeeded")
          )
            break;
          await page.waitForTimeout(250);
        }
        check(
          rows.length === out - n &&
            rows.every((row) => row.status === "succeeded"),
          "jobs",
        );
        const entries = readFileSync(tracePath, "utf8")
          .slice(traceOffset)
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((s) => JSON.parse(s));
        for (const row of rows)
          spectral += entries.filter(
            (e) =>
              e.phase === "spectral.run" && e.snapshotHash === row.content_hash,
          ).length;
        check(spectral === rows.length, "spectral");
      }
      console.log(
        JSON.stringify({
          name,
          action,
          issues,
          spectral,
          statuses: puts.map((p) => p.status),
          units: candidate.length,
          lines:
            candidate.split("\n").length - Number(candidate.endsWith("\n")),
          rejected,
          jobs: out - n,
          ms: Math.round(data.cost),
          blocking: Math.round(data.blocking),
          ack: puts[0] ? Math.round(puts[0].time - start) : null,
          heapKiB: measuredHeap,
          counters,
          calls: data.calls,
        }),
      );
      if (issues.length) failed++;
    } finally {
      await ctx.unrouteAll({ behavior: "wait" });
      await ctx.close();
    }
  }
} finally {
  await browser.close();
  await pool.end();
}
if (failed) throw Error(failed + " intent checks failed");
