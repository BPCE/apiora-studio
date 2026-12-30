// Opt-in local API/worker validation. State and trace files remain outside Git.
import { pathsNavigation } from "./paths-navigation-live.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const frontend = createRequire(`${root}/apps/frontend/package.json`);
const backend = createRequire(`${root}/apps/backend/package.json`);
const { chromium } = frontend("@playwright/test");
const { parse, parseDocument } = frontend("yaml");
const state = JSON.parse(readFileSync(process.argv[2], "utf8"));
const frontendUrl =
  process.env.PATHS_REVIEW_FRONTEND_URL ?? "http://127.0.0.1:4215";
for (const url of [state.api, frontendUrl, state.databaseUrl]) {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname))
    throw Error("Isolated local services required");
}
const pool = new (backend("pg").Pool)({ connectionString: state.databaseUrl });
const browser = await chromium.launch({ headless: true });
const results = [];
const selected = new Set((process.argv[3] ?? "").split(",").filter(Boolean));
if ([...selected].some((name) => !/^[a-z0-9-]+$/.test(name)))
  throw Error("Invalid scenario name");
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(read, predicate, label) {
  for (let attempt = 0; attempt < 450; attempt++) {
    const value = await read();
    if (predicate(value)) return value;
    await pause(100);
  }
  throw Error(`Timed out: ${label}`);
}
async function api(path, options = {}) {
  const response = await fetch(`${state.api}/v1${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${state.token}`,
      "content-type": "application/json",
      ...options.headers,
    },
  });
  assert(response.ok, `API ${path}: ${response.status}`);
  return response.json();
}
async function jobs(projectId) {
  return (
    await pool.query(
      "select j.id,j.status,j.spec_revision::text,r.content_hash from lint_jobs j join project_spec_revisions r on r.project_id=j.project_id and r.revision=j.spec_revision where j.project_id=$1 order by j.spec_revision",
      [projectId],
    )
  ).rows;
}
async function settled(projectId) {
  return until(
    () => jobs(projectId),
    (rows) =>
      rows.length &&
      rows.every((row) => !["queued", "running"].includes(row.status)),
    "settled jobs",
  );
}
function sourceFor(version) {
  return `${version === "2.0" ? 'swagger: "2.0"' : `openapi: ${version}`}\ninfo: { title: Paths review ${randomUUID()}, version: 1.0.0 }\npaths:\n  /customers:\n    post: # Keep creation comment\n      summary: Create customer\n      operationId: createCustomer\n      responses: { '200': { description: Success } }\n    get:\n      summary: List customers\n      operationId: listCustomers\n      responses: { '200': { description: Success } }\n  /payments:\n    put:\n      summary: Update payment\n      operationId: updatePayment\n      responses: { '200': { description: Success } }\n  /accounts:\n    get:\n      summary: List accounts\n      operationId: listAccounts\n      responses: { '200': { description: Success } }\n`;
}
async function snapshot(page) {
  return page.evaluate(() => {
    const host = window.ng.getComponent(
      document.querySelector("app-project-paths-page"),
    );
    return {
      revision: host.specSession.getRevision(),
      entry: host.specSession.get(host.projectId),
    };
  });
}
async function move(page, from, to, { cancel = false, inspect } = {}) {
  const rows = page.locator("tbody tr");
  const start = await rows
    .nth(from)
    .getByRole("button", { name: /^Reorder/ })
    .boundingBox();
  const end = await rows.nth(to).boundingBox();
  assert(start && end, "Rows missing");
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2, start.y + 12, { steps: 4 });
  await page.mouse.move(end.x + 8, end.y + end.height / 2, { steps: 12 });
  await pause(100);
  if (inspect) await inspect();
  if (cancel) await page.keyboard.press("Escape");
  await page.mouse.up();
}
async function keyMove(page, index, direction) {
  await page
    .locator("tbody tr")
    .nth(index)
    .getByRole("button", { name: /^Reorder/ })
    .press(`Alt+Arrow${direction}`);
  await page.evaluate(() => new Promise(requestAnimationFrame));
}
try {
  const scenarios = [
    ["simple-2", "2.0", "simple", 1],
    ["simple-30", "3.0.3", "simple", 1],
    ["simple-31", "3.1.0", "simple", 1],
    ["cancel", "3.1.0", "cancel", 0],
    ["same-position", "3.1.0", "same", 0],
    ["ten-rapid", "3.1.0", "burst", 1],
    ["drop-then-edit", "3.1.0", "edit", 1],
    ["inverse-original-format", "3.1.0", "inverse", 1],
    ["inverse-normalized-format", "3.1.0", "inverse-normalized", 0],
  ];
  for (const [name, version, kind, expectedPuts] of scenarios) {
    if (selected.size && !selected.has(name)) continue;
    const rawSource = sourceFor(version);
    const source =
      kind === "inverse-normalized"
        ? parseDocument(rawSource).toString({ lineWidth: 0 })
        : rawSource;
    const project = await api("/projects/import", {
      method: "POST",
      body: JSON.stringify({ content: source }),
    });
    await until(
      async () =>
        (
          await pool.query(
            "select count(*)::int as pending from ruleset_promotions where target_project_id=$1 and completed_at is null",
            [project.id],
          )
        ).rows[0].pending,
      (count) => count === 0,
      "promotions",
    );
    await settled(project.id);
    const context = await browser.newContext();
    try {
      await context.addInitScript((token) => {
        if (location.href === "about:blank") return;
        sessionStorage.setItem("apiora.workspace.token", token);
      }, state.token);
      await context.route("http://localhost:3000/**", async (route) => {
        const url = new URL(route.request().url());
        const response = await route.fetch({
          url: `${state.api}${url.pathname}${url.search}`,
        });
        await route.fulfill({ response });
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      let puts = 0;
      page.on("request", (request) => {
        if (request.method() === "PUT" && request.url().endsWith("/spec"))
          puts++;
      });
      await page.goto(`${frontendUrl}/workspace/projects/${project.id}/paths`);
      await page.locator("tbody tr").first().waitFor();
      await pause(500);
      const before = await snapshot(page);
      const baselineJobs = await settled(project.id);
      const oldRevisions = (
        await pool.query(
          "select count(*)::int as count from project_spec_revisions where project_id=$1",
          [project.id],
        )
      ).rows[0].count;
      const traceOffset = readFileSync(
        `${state.directory}/trace.jsonl`,
        "utf8",
      ).length;
      const inspect = async () => {
        assert.equal(puts, 0, "No PUT during drag");
        assert.equal(
          (await jobs(project.id)).length,
          baselineJobs.length,
          "No jobs during drag",
        );
        assert.deepEqual(
          await snapshot(page),
          before,
          "No session mutation during drag",
        );
      };
      const started = performance.now();
      if (["simple", "cancel", "same", "edit"].includes(kind)) {
        await move(page, 3, kind === "same" ? 3 : 0, {
          cancel: kind === "cancel",
          inspect,
        });
        if (kind === "edit") {
          await until(
            () =>
              page
                .locator("tbody tr")
                .first()
                .locator('[formControlName="path"]')
                .inputValue(),
            (value) => value === "/accounts",
            "dropped group rendered",
          );
          await page
            .locator("tbody tr")
            .first()
            .locator('[formControlName="action"]')
            .fill("List active accounts");
        }
      } else if (kind === "burst") {
        for (let index = 0; index < 9; index++)
          await keyMove(page, index % 2 ? 0 : 1, index % 2 ? "Down" : "Up");
        await keyMove(page, 3, "Up");
      } else {
        // Cross-path inverse: identical native order; bytes also match with normalized input.
        await keyMove(page, 3, "Up");
        await keyMove(page, 2, "Down");
      }
      const interactionMs = performance.now() - started;
      await pause(1800);
      const afterJobs = await settled(project.id);
      const added = afterJobs.filter(
        (job) => !baselineJobs.some((old) => old.id === job.id),
      );
      const hashes = new Set(added.map((job) => job.content_hash));
      const events = readFileSync(`${state.directory}/trace.jsonl`, "utf8")
        .slice(traceOffset)
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      const runs = events.filter(
        (event) =>
          event.phase === "spectral.run" && hashes.has(event.snapshotHash),
      ).length;
      const revisions =
        (
          await pool.query(
            "select count(*)::int as count from project_spec_revisions where project_id=$1",
            [project.id],
          )
        ).rows[0].count - oldRevisions;
      const after = await snapshot(page);
      const saved = await api(`/projects/${project.id}/spec`);
      assert.equal(puts, expectedPuts, `${name}: PUTs`);
      assert.equal(revisions, expectedPuts, `${name}: revisions`);
      assert.equal(added.length, expectedPuts, `${name}: jobs`);
      assert(
        added.every((job) => job.status === "succeeded"),
        `${name}: successful jobs`,
      );
      assert.equal(runs, expectedPuts, `${name}: Spectral runs`);
      assert.deepEqual(errors, [], "No browser errors");
      if (kind !== "edit")
        assert.deepEqual(parse(saved.content), parse(source));
      if (!expectedPuts && !kind.startsWith("inverse"))
        assert.deepEqual(after, before);
      if (kind === "edit")
        assert.equal(
          parse(saved.content).paths["/accounts"].get.summary,
          "List active accounts",
        );
      results.push({
        name,
        version,
        puts,
        revisions,
        jobs: added.length,
        spectralRuns: runs,
        localRevisions: after.revision - before.revision,
        interactionMs: Math.round(interactionMs),
        passed: true,
      });
    } finally {
      await context.close();
    }
  }
  if (!selected.size || selected.has("navigation"))
    await pathsNavigation({
      browser,
      state,
      frontendUrl,
      api,
      pool,
      settled,
      until,
      move,
      sourceFor,
      parse,
      results,
    });
} finally {
  writeFileSync(
    `${state.directory}/paths-results${selected.size ? `-${[...selected].join("-")}` : ""}.json`,
    JSON.stringify(results, null, 2),
  );
  console.log(JSON.stringify(results, null, 2));
  await browser.close();
  await pool.end();
}
