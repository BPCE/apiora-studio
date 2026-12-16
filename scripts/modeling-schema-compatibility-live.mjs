// Opt-in local validation: no production service or private contract is accessed.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const frontend = createRequire(`${root}/apps/frontend/package.json`);
const backend = createRequire(`${root}/apps/backend/package.json`);
const { chromium } = frontend("@playwright/test");
const { parse } = frontend("yaml");
const state = JSON.parse(readFileSync(process.argv[2], "utf8"));
const frontendUrl =
  process.env.MODELING_SCHEMA_FRONTEND_URL ?? "http://127.0.0.1:4216";
for (const url of [state.api, frontendUrl, state.databaseUrl]) {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname))
    throw Error("Isolated local services required");
}
const pool = new (backend("pg").Pool)({ connectionString: state.databaseUrl });
const browser = await chromium.launch({ headless: true });
const results = [];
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
      rows.every((job) => !["queued", "running"].includes(job.status)),
    "settled jobs",
  );
}
function sourceFor(version) {
  return `openapi: ${version}
info: { title: Primitive schema review ${randomUUID()}, version: 1.0.0 }
paths: {}
components:
  schemas:
    Email: # Preserve this comment
      description: User email address
      type: string
      format: test
      example: john.smith@example.com
      x-owner: Customers
    User:
      type: object
      properties:
        username: { type: string }
        email: { $ref: '#/components/schemas/Email' }
    EmailAlias:
      $ref: '#/components/schemas/Email'
`;
}
async function editFormat(page, value) {
  await page
    .getByRole("button", { name: "Schema details", exact: true })
    .click();
  assert.equal(
    await page.locator("#detail-format").inputValue(),
    value === "Vendor:Email-v2" ? "test" : "Vendor:Email-v2",
  );
  await page.locator("#detail-format").fill(value);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("dialog").waitFor({ state: "hidden" });
}
try {
  for (const version of ["3.0.2", "3.0.3", "3.1.0"]) {
    const source = sourceFor(version);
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
    const baseline = await settled(project.id);
    const revisionsBefore = (
      await pool.query(
        "select count(*)::int as count from project_spec_revisions where project_id=$1",
        [project.id],
      )
    ).rows[0].count;
    const traceOffset = readFileSync(
      `${state.directory}/trace.jsonl`,
      "utf8",
    ).length;
    const context = await browser.newContext();
    try {
      await context.addInitScript(
        (token) => sessionStorage.setItem("apiora.workspace.token", token),
        state.token,
      );
      await context.route("http://localhost:3000/**", async (route) => {
        const url = new URL(route.request().url());
        const response = await route.fetch({
          url: `${state.api}${url.pathname}${url.search}`,
        });
        await route.fulfill({ response });
      });
      const page = await context.newPage();
      let puts = 0;
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => {
        if (request.method() === "PUT" && request.url().endsWith("/spec"))
          puts++;
      });
      await page.goto(
        `${frontendUrl}/workspace/projects/${project.id}/modeling`,
      );
      const email = page
        .locator(".modeling-explorer__model-row")
        .filter({ has: page.getByText("Email", { exact: true }) });
      await email.locator(".modeling-explorer__model-name").click();
      await page
        .getByRole("button", { name: "Schema details", exact: true })
        .click();
      assert.equal(await page.locator("#detail-format").inputValue(), "test");
      await page.keyboard.press("Escape");
      await pause(800);
      assert.equal(puts, 0, "Opening/canceling never saves");
      assert.equal(
        (await jobs(project.id)).length,
        baseline.length,
        "Opening/canceling never creates a job",
      );
      const original = await api(`/projects/${project.id}/spec`);
      assert.deepEqual(parse(original.content), parse(source));
      // Two real root edits inside the existing quiet window produce one durable write.
      await editFormat(page, "Vendor:Email-v2");
      await editFormat(page, "Vendor:Email-v3");
      await until(
        () => api(`/projects/${project.id}/spec`),
        (saved) =>
          parse(saved.content).components.schemas.Email.format ===
          "Vendor:Email-v3",
        "custom format saved",
      );
      await settled(project.id);
      assert.equal(puts, 1, "Rapid root edits coalesce to one PUT");
      await email
        .getByRole("button", { name: "Rename model", exact: true })
        .click();
      const name = page.locator(".modeling-explorer__model-row input");
      await name.fill("ContactEmail");
      await name.press("Enter");
      const expected = parse(source);
      expected.components.schemas.ContactEmail = {
        ...expected.components.schemas.Email,
        format: "Vendor:Email-v3",
      };
      delete expected.components.schemas.Email;
      expected.components.schemas.User.properties.email.$ref =
        "#/components/schemas/ContactEmail";
      expected.components.schemas.EmailAlias.$ref =
        "#/components/schemas/ContactEmail";
      const saved = await until(
        () => api(`/projects/${project.id}/spec`),
        (current) => !!parse(current.content).components.schemas.ContactEmail,
        "primitive rename saved",
      );
      await pause(800);
      const added = (await settled(project.id)).filter(
        (job) => !baseline.some((old) => old.id === job.id),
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
        ).rows[0].count - revisionsBefore;
      assert.deepEqual(parse(saved.content), expected);
      assert(saved.content.includes("# Preserve this comment"));
      assert.equal(puts, 2);
      assert.equal(revisions, 2);
      assert.equal(added.length, 2);
      assert(added.every((job) => job.status === "succeeded"));
      assert.equal(runs, 2);
      await page.reload();
      await page
        .locator(".modeling-explorer__model-row")
        .filter({ has: page.getByText("ContactEmail", { exact: true }) })
        .waitFor();
      await pause(800);
      assert.equal(puts, 2, "Reload never adds a PUT");
      assert.equal(
        (await jobs(project.id)).length,
        baseline.length + 2,
        "Reload never adds a lint job",
      );
      assert.deepEqual(errors, []);
      results.push({
        version,
        openOrCancelPuts: 0,
        effectiveRootEdits: 3,
        puts,
        revisions,
        jobs: added.length,
        spectralRuns: runs,
        reloadPuts: 0,
        passed: true,
      });
    } finally {
      await context.close();
    }
  }
} finally {
  writeFileSync(
    `${state.directory}/schema-compatibility-results.json`,
    JSON.stringify(results, null, 2),
  );
  console.log(JSON.stringify(results, null, 2));
  await browser.close();
  await pool.end();
}
