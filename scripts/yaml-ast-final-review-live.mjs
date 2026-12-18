// Opt-in review against the isolated environment created by modeling-review-environment.mjs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const root = resolve(import.meta.dirname, "..");
const req = createRequire(`${root}/apps/frontend/package.json`);
const backend = createRequire(`${root}/apps/backend/package.json`);
const { chromium } = req("@playwright/test");
const state = JSON.parse(readFileSync(process.argv[2], "utf8"));
const frontend =
  process.env.YAML_REVIEW_FRONTEND_URL ?? "http://127.0.0.1:4200";
assert(
  /^modeling_review_[a-f0-9]{32}$/.test(state.dbName),
  "Isolated review database required",
);
assert.equal(new URL(state.databaseUrl).pathname, `/${state.dbName}`);
const local = (url) =>
  ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
for (const url of [state.api, state.databaseUrl, frontend])
  assert(local(url), "Isolated local services required");
const pool = new (backend("pg").Pool)({ connectionString: state.databaseUrl });
const browser = await chromium.launch();
const record = { passed: false, browserOrigins: [] };
const origins = new Set();
async function api(path, options = {}) {
  return fetch(`${state.api}/v1${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${state.token}`,
      "content-type": "application/json",
      ...options.headers,
    },
  });
}
async function json(path, options) {
  const response = await api(path, options);
  assert(response.ok, `API ${path}: ${response.status}`);
  return response.json();
}
async function until(read, predicate, label) {
  for (let i = 0; i < 450; i++) {
    const value = await read();
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw Error(`Timed out: ${label}`);
}
try {
  const source = `openapi: 3.1.0\ninfo:\n  title: Final review ${randomUUID()}\n  version: 1.0.0\npaths: {}\ncomponents:\n  schemas:\n    Customer:\n      type: object\n      properties:\n        name: {type: string}\n`;
  const project = await json("/projects/import", {
    method: "POST",
    body: JSON.stringify({ content: source }),
  });
  await until(
    async () =>
      Number(
        (
          await pool.query(
            "select count(*) as count from ruleset_promotions where target_project_id=$1 and completed_at is null",
            [project.id],
          )
        ).rows[0].count,
      ),
    (x) => x === 0,
    "promotions drained",
  );
  const summary = await until(
    () => json(`/projects/${project.id}/lint`),
    (x) => x.status === "succeeded" && !x.stale,
    "published lint",
  );
  const diagnostics = await json(
    `/projects/${project.id}/lint/diagnostics?limit=100&publicationId=${summary.publicationId}`,
  );
  assert(diagnostics.items.length > 0, "Expected real worker diagnostics");
  const saved = await json(`/projects/${project.id}/spec`);
  record.publishedDiagnostics = diagnostics.items.length;
  record.positionsMatchSavedYaml = diagnostics.items.every(
    (item) =>
      item.line == null ||
      saved.content.split("\n")[item.line - 1]?.includes("name:"),
  );
  assert(record.positionsMatchSavedYaml);
  const summaryResponse = await api(`/projects/${project.id}/lint`);
  const etag = summaryResponse.headers.get("etag");
  await summaryResponse.arrayBuffer();
  assert(etag);
  const before = (
    await pool.query(
      "select count(*)::int as count from lint_jobs where project_id=$1",
      [project.id],
    )
  ).rows[0].count;
  const reused = await api(`/projects/${project.id}/lint`, {
    headers: { "If-None-Match": etag },
  });
  assert.equal(reused.status, 304);
  const after = (
    await pool.query(
      "select count(*)::int as count from lint_jobs where project_id=$1",
      [project.id],
    )
  ).rows[0].count;
  assert.equal(after, before);
  record.resultReuse = { httpStatus: 304, newJobs: after - before };
  if (process.env.YAML_REVIEW_PREVIOUS_ENGINE_ARTIFACT) {
    const previous = JSON.parse(
      readFileSync(process.env.YAML_REVIEW_PREVIOUS_ENGINE_ARTIFACT, "utf8"),
    );
    const engine = await import(`${root}/apps/linter/dist/engine.js`);
    const { RESOLVER_POLICY_ID } = await import(
      `${root}/apps/linter/dist/model.js`
    );
    const previousEngine = engine.executionEngineId(
      previous.fingerprint,
      process.versions.node,
      RESOLVER_POLICY_ID,
    );
    assert.notEqual(
      previousEngine,
      state.engineId,
      "A changed distributed build needs a different engine identity",
    );
    const started = execFileSync(
      "ps",
      ["-p", String(state.workerPid), "-o", "lstart="],
      { encoding: "utf8" },
    ).trim();
    assert.equal(
      started,
      state.processStarts.worker,
      "Review worker PID identity changed",
    );
    await until(
      async () =>
        Number(
          (
            await pool.query(
              "select count(*) as count from lint_jobs where status in ('queued','running')",
            )
          ).rows[0].count,
        ),
      (x) => x === 0,
      "worker idle",
    );
    process.kill(state.workerPid, "SIGSTOP");
    try {
      const request = {
        content: saved.content + "\n# engine-compatibility-review\n",
        saveRequestId: randomUUID(),
      };
      await json(`/projects/${project.id}/spec`, {
        method: "PUT",
        headers: { "If-Match": saved.etag },
        body: JSON.stringify(request),
      });
      const row = (
        await pool.query(
          "select engine_id,status from lint_jobs where project_id=$1 order by created_at desc limit 1",
          [project.id],
        )
      ).rows[0];
      assert.equal(row.status, "queued");
      assert.equal(row.engine_id, state.engineId);
      const { LintJobAdapter } = backend("@apiora/lint-persistence");
      const { drizzle } = backend("drizzle-orm/node-postgres");
      const queue = new LintJobAdapter(drizzle(pool));
      assert.equal(
        await queue.claim(
          `review-incompatible-${randomUUID()}`,
          previousEngine,
          10000,
        ),
        null,
      );
      const pending = await json(`/projects/${project.id}/lint`);
      assert.equal(pending.stale, true);
      record.engineCompatibility = {
        previousEngine,
        currentEngine: state.engineId,
        incompatibleClaim: null,
        oldPublicationStale: true,
      };
    } finally {
      process.kill(state.workerPid, "SIGCONT");
    }
    const next = await until(
      () => json(`/projects/${project.id}/lint`),
      (x) =>
        x.status === "succeeded" &&
        !x.stale &&
        x.publicationId !== summary.publicationId,
      "new engine publication",
    );
    const stalePage = await api(
      `/projects/${project.id}/lint/diagnostics?limit=100&publicationId=${summary.publicationId}`,
    );
    assert.equal(stalePage.status, 409);
    record.engineCompatibility.stalePublicationStatus = 409;
    record.engineCompatibility.newPublication = Boolean(next.publicationId);
  }
  const context = await browser.newContext({
    proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1,localhost" },
  });
  context.on("request", (request) =>
    origins.add(new URL(request.url()).origin),
  );
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (!local(url) && !["blob:", "data:"].includes(url.protocol))
      return route.abort("blockedbyclient");
    if (url.origin === "http://localhost:3000") {
      const response = await route.fetch({
        url: `${state.api}${url.pathname}${url.search}`,
      });
      return route.fulfill({ response });
    }
    return route.continue();
  });
  await context.addInitScript((token) => {
    if (location.href === "about:blank") return;
    sessionStorage.setItem("apiora.workspace.token", token);
  }, state.token);
  const page = await context.newPage();
  await page.goto(`${frontend}/workspace/projects/${project.id}/modeling`);
  await page.locator(".modeling-explorer__model-name").first().waitFor();
  await page.getByRole("button", { name: "Code Editor", exact: true }).click();
  await page.locator(".ace_editor").waitFor();
  const broken = saved.content.replace(/^\s+version:.*\n/m, "");
  await page.evaluate(
    (content) =>
      window.ace
        .edit(document.querySelector(".ace_editor"))
        .setValue(content, -1),
    broken,
  );
  await page.waitForFunction(() =>
    window.ace
      .edit(document.querySelector(".ace_editor"))
      .session.getAnnotations()
      .some((item) => item.text.includes("info.version")),
  );
  const annotation = await page.evaluate(() =>
    window.ace
      .edit(document.querySelector(".ace_editor"))
      .session.getAnnotations()
      .find((item) => item.text.includes("info.version")),
  );
  const expectedRow = broken.split("\n").findIndex((line) => line === "info:");
  record.ace = { expectedRow, annotationRow: annotation.row };
  assert.equal(
    annotation.row,
    expectedRow,
    "Ace annotation must use a zero-based source row",
  );
  await page
    .locator(".openapi-yaml-editor__problem-item")
    .filter({ hasText: "info.version" })
    .click();
  const cursor = await page.evaluate(() =>
    window.ace.edit(document.querySelector(".ace_editor")).getCursorPosition(),
  );
  assert.equal(cursor.row, expectedRow);
  record.ace.cursorRow = cursor.row;
  const markers = await page.evaluate(() =>
    Object.values(
      window.ace
        .edit(document.querySelector(".ace_editor"))
        .session.getMarkers(),
    )
      .filter((item) => item.clazz?.includes("problem-line"))
      .map((item) => item.range.start.row),
  );
  assert(markers.includes(expectedRow));
  record.ace.markerRows = markers;
  await context.close();
  record.passed = true;
} finally {
  record.browserOrigins = [...origins].sort();
  writeFileSync(
    `${state.directory}/yaml-ast-final-results.json`,
    JSON.stringify(record, null, 2) + "\n",
  );
  console.log(JSON.stringify(record));
  await browser.close();
  await pool.end();
}
