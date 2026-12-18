// Opt-in review harness: real local Nest API, Postgres, S3 and the unmodified worker.
// Pass a private state file from an isolated test environment; credentials never enter reports.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const frontend = createRequire(`${root}/apps/frontend/package.json`);
const backend = createRequire(`${root}/apps/backend/package.json`);
const { chromium } = frontend("@playwright/test");
const { parse } = frontend("yaml");
const { Pool } = backend("pg");
const state = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (!new URL(state.api).hostname.match(/^(127\.0\.0\.1|localhost|\[::1\])$/))
  throw new Error("Local review API required");
const pool = new Pool({ connectionString: state.databaseUrl });
const browser = await chromium.launch({ headless: true });
const results = [];
const selectedScenarios = process.argv[3]?.split(",");
const resultFile = selectedScenarios
  ? `results-${selectedScenarios.join("-")}.json`
  : "results.json";
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const publicDocument = (content) =>
  Object.fromEntries(
    Object.entries(parse(content)).filter(
      ([key]) => !key.startsWith("x-apiora-"),
    ),
  );
const hash = (content) => createHash("sha256").update(content).digest("hex");
async function until(read, predicate, label, timeout = 45000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await read();
    if (predicate(value)) return value;
    await sleep(100);
  }
  throw new Error(`Timed out: ${label}`);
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
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      `API ${path}: HTTP ${response.status}: ${JSON.stringify(body)}`,
    );
  return body;
}
async function jobs(projectId) {
  return (
    await pool.query(
      "select j.id,j.request_id,j.publication_mode,j.status,j.spec_revision::text,j.attempt_count,j.result_quality,j.last_error_code,r.content_hash from lint_jobs j join project_spec_revisions r on r.project_id=j.project_id and r.revision=j.spec_revision where j.project_id=$1 order by j.spec_revision",
      [projectId],
    )
  ).rows;
}
async function settled(projectId) {
  return until(
    () => jobs(projectId),
    (rows) =>
      rows.length > 0 &&
      rows.every((row) => !["queued", "running"].includes(row.status)),
    "settled jobs",
  );
}
function sourceFor(title, version = "3.0.3") {
  const catalog =
    version === "2.0" ? "definitions:" : "components:\n  schemas:";
  const indent = version === "2.0" ? "  " : "    ";
  const schemas = `Customer:\n  type: object\n  description: Keep customer metadata\n  properties:\n    id: { type: string, format: uuid } # Identifier comment\n    name: { type: string, minLength: 1 }\n    address:\n      type: object\n      properties:\n        city: { type: string }\n        street: { type: string }\n  required: [id]\nPayment:\n  type: object\n  properties:\n    amount: { type: number, minimum: 0 }`;
  return `${version === "2.0" ? 'swagger: "2.0"' : `openapi: ${version}`}\ninfo: { title: ${title}, version: 1.0.0 }\npaths: {}\n${catalog}\n${schemas
    .split("\n")
    .map((line) => indent + line)
    .join("\n")}\n`;
}
async function snapshot(page) {
  return page.evaluate(() => {
    const component = window.ng.getComponent(
      document.querySelector("app-project-modeling-page"),
    );
    const selected = component.selectedModel();
    const entry = component.specSession.get(component.projectId);
    return {
      selectedModelId: component.selectedModelId(),
      models: component
        .models()
        .map((model) => ({ id: model.id, name: model.name })),
      fields: selected?.fields.map((field) => ({
        id: field.id,
        name: field.name,
        expanded: field.expanded,
      })),
      canonical: entry.doc,
      exportYaml: entry.exportYaml,
      persistedYaml: entry.persistedYaml,
      selectedFieldId: component.selectedFieldId(),
    };
  });
}
async function nameHandle(page) {
  const snap = await snapshot(page);
  const name = snap.fields.find((field) => field.name === "name");
  if (!name) throw new Error("Name field is missing");
  const input = page.locator(
    `#modeling-field-${snap.selectedModelId}-${name.id}`,
  );
  return input.locator("..").locator(".field-row__drag");
}
async function pointerMove(page, cancel = false, same = false) {
  const handle = await nameHandle(page);
  const rows = page.locator(
    "app-modeling-fields-tree > .fields-tree > app-modeling-field-row",
  );
  const from = await handle.boundingBox();
  const to = await rows
    .first()
    .locator(".field-row__drag")
    .first()
    .boundingBox();
  assert(from && to);
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, {
    steps: 10,
  });
  if (same)
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2, {
      steps: 10,
    });
  if (cancel) await page.keyboard.press("Escape");
}
async function runScenario(
  name,
  action,
  version = "3.0.3",
  fixture = sourceFor,
) {
  if (selectedScenarios && !selectedScenarios.includes(name)) return;
  const title = `Modeling Review ${name} ${randomUUID().slice(0, 8)}`;
  const project = await api("/projects/import", {
    method: "POST",
    body: JSON.stringify({ content: fixture(title, version) }),
  });
  await until(
    () =>
      pool
        .query(
          "select count(*)::int as pending from ruleset_promotions where target_project_id=$1 and completed_at is null",
          [project.id],
        )
        .then((result) => result.rows[0].pending),
    (count) => count === 0,
    "project creation promotion drained",
  );
  await settled(project.id);
  const context = await browser.newContext();
  await context.addInitScript((token) => {
    if (location.href === "about:blank") return;
    sessionStorage.setItem("apiora.workspace.token", token);
  }, state.token);
  const requests = [];
  const responses = [];
  const errors = [];
  let droppedAcknowledgement = false;
  await context.route("http://localhost:3000/**", async (route) => {
    const url = new URL(route.request().url());
    const latency = /^burst-\d+-(\d+)$/.exec(name);
    if (latency && route.request().method() === "PUT")
      await sleep(Number(latency[1]));
    const response = await route.fetch({
      url: `${state.api}${url.pathname}${url.search}`,
    });
    if (
      name === "late-ack" &&
      route.request().method() === "PUT" &&
      responses.length === 0
    )
      await sleep(350);
    if (
      name === "lost-ack-retry" &&
      route.request().method() === "PUT" &&
      !droppedAcknowledgement
    ) {
      droppedAcknowledgement = true;
      await route.abort("failed");
      return;
    }
    await route.fulfill({ response });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (
      request.method() === "PUT" &&
      request.url().endsWith(`/projects/${project.id}/spec`)
    )
      requests.push(JSON.parse(request.postData()));
  });
  page.on("response", (response) => {
    if (
      response.request().method() === "PUT" &&
      response.url().endsWith(`/projects/${project.id}/spec`)
    )
      responses.push(response.status());
  });
  await page.goto(
    `${process.env.MODELING_REVIEW_FRONTEND_URL ?? "http://localhost:4200"}/workspace/projects/${project.id}/modeling`,
  );
  await page.locator("input.field-row__name").first().waitFor();
  await sleep(1000);
  const baseline = await settled(project.id);
  const before = await snapshot(page);
  const beforeSpec = await api(`/projects/${project.id}/spec`);
  const baselineLint = await api(`/projects/${project.id}/lint`);
  const baselineDiagnostics = await api(
    `/projects/${project.id}/lint/diagnostics?limit=100&publicationId=${baselineLint.publicationId}`,
  );
  const baselineUnpositioned = new Set(
    baselineDiagnostics.items
      .filter((item) => item.line === undefined || item.line === null)
      .map((item) => item.path),
  );
  const traceOffset = readFileSync(
    `${state.directory}/trace.jsonl`,
    "utf8",
  ).length;
  const oldRequests = requests.length;
  const duringDrag = [];
  const inspectDuringDrag = async () => {
    duringDrag.push({
      puts: requests.length - oldRequests,
      jobs: (await jobs(project.id)).length - baseline.length,
    });
    assert.equal(
      requests.length,
      oldRequests,
      "No PUT may be sent during drag",
    );
    assert.equal(
      (await jobs(project.id)).length,
      baseline.length,
      "No lint job may be requested during drag",
    );
  };
  const record = {
    scenario: name,
    version,
    projectId: project.id,
    baselineJobs: baseline.length,
  };
  try {
    await action({ page, project, beforeSpec, inspectDuringDrag });
    await sleep(1800);
    const afterJobs = await settled(project.id);
    const added = afterJobs.filter(
      (row) => !baseline.some((old) => old.id === row.id),
    );
    const after = await snapshot(page);
    const saved = await api(`/projects/${project.id}/spec`);
    const trace = readFileSync(`${state.directory}/trace.jsonl`, "utf8")
      .slice(traceOffset)
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const hashes = new Set(added.map((job) => job.content_hash));
    const runs = trace.filter(
      (event) =>
        event.phase === "spectral.run" && hashes.has(event.snapshotHash),
    );
    const dispatches = trace.filter(
      (event) =>
        event.event === "piscina-dispatch" &&
        added.some((job) => job.id === event.jobId),
    );
    const lint = await api(`/projects/${project.id}/lint`);
    const diagnostics = await api(
      `/projects/${project.id}/lint/diagnostics?limit=100&publicationId=${lint.publicationId}`,
    );
    Object.assign(record, {
      putRequests: requests.length - oldRequests,
      putStatuses: responses,
      jobsCreated: added.length,
      claims: added.reduce((sum, job) => sum + job.attempt_count, 0),
      spectralRuns: runs.length,
      dispatches: dispatches.length,
      statuses: added.map((job) => job.status),
      hashes: added.map((job) => job.content_hash),
      finalRevision: saved.specRevision,
      diagnostics,
      lint,
      duringDrag,
      stableModelIds:
        JSON.stringify(before.models) === JSON.stringify(after.models),
      stableFieldIds: before.fields.every((field) =>
        after.fields.some((item) => item.id === field.id),
      ),
      selectedModelPreserved: before.selectedModelId === after.selectedModelId,
      expansionPreserved: before.fields.every(
        (field) =>
          after.fields.find((item) => item.id === field.id)?.expanded ===
          field.expanded,
      ),
      canonicalMatchesExport:
        JSON.stringify(parse(after.exportYaml)) ===
        JSON.stringify(after.canonical),
      exportMatchesSaved:
        JSON.stringify(publicDocument(after.exportYaml)) ===
        JSON.stringify(publicDocument(saved.content)),
      initialHash: hash(beforeSpec.content),
      finalHash: hash(saved.content),
      errors,
    });
    assert.equal(record.stableModelIds, true);
    assert.equal(record.stableFieldIds, true);
    if (
      !["move-then-edit", "stale-precondition"].includes(name) &&
      !name.startsWith("p0-integrity") &&
      !name.startsWith("burst-") &&
      name !== "p0-shared-neighbor"
    )
      assert.deepEqual(
        publicDocument(saved.content),
        publicDocument(beforeSpec.content),
      );
    if (name.startsWith("p0-integrity") || name === "p0-shared-neighbor") {
      const expected = publicDocument(beforeSpec.content);
      const catalog =
        version === "2.0" ? expected.definitions : expected.components.schemas;
      catalog.Customer.properties.name.description =
        "Only this property changed";
      assert.deepEqual(publicDocument(saved.content), expected);
      assert.equal(record.putRequests, 1);
      assert.equal(record.jobsCreated, 1);
      assert.equal(record.spectralRuns, 1);
      if (name === "p0-shared-neighbor") {
        assert(saved.content.includes("&address"));
        assert(saved.content.includes("Home: *address"));
        assert(saved.content.includes("Work: *address"));
        record.anchorsPreserved = true;
      }
      record.unrelatedSubtreesPreserved = true;
    }
    if (name.startsWith("burst-")) {
      const count = Number(name.split("-")[1]);
      const expected = publicDocument(beforeSpec.content);
      expected.components.schemas.Customer.properties.name.description = `Burst edit ${count}`;
      assert.deepEqual(publicDocument(saved.content), expected);
      record.unrelatedSubtreesPreserved = true;
      record.userChanges = count;
      record.networkLatencyMs = Number(name.split("-")[2]);
      record.revisionsPersisted =
        Number(saved.specRevision) - Number(beforeSpec.specRevision);
      record.swaggerRefreshes = await page.evaluate(
        () => window.__modelingSwaggerRenders ?? 0,
      );
    }
    const swagger = await until(
      () =>
        page.evaluate(() => {
          const element = document.querySelector("app-swagger-preview");
          const preview = element && window.ng.getComponent(element);
          return preview?.swaggerUi?.specSelectors?.specJson?.().toJS() ?? null;
        }),
      (value) => value !== null,
      "Swagger UI specification loaded",
    );
    assert.deepEqual(swagger, publicDocument(after.exportYaml));
    record.swaggerMatchesSession = true;
    assert.equal(record.canonicalMatchesExport, true);
    if (name === "stale-precondition") {
      assert.equal(record.exportMatchesSaved, false);
      assert(responses.includes(412));
      assert(saved.content.includes("# concurrent-writer"));
    } else assert.equal(record.exportMatchesSaved, true);
    assert.equal(record.selectedModelPreserved, true);
    assert.equal(record.expansionPreserved, true);
    assert.equal(errors.length, 0);
    if (["cancelled", "same-position", "p0-refused-cycle"].includes(name)) {
      assert.equal(record.putRequests, 0);
      assert.equal(record.jobsCreated, 0);
      assert.equal(record.spectralRuns, 0);
    }
    if (name === "lost-ack-retry") {
      assert.equal(record.putRequests, 2);
      assert.equal(requests[0].saveRequestId, requests[1].saveRequestId);
      assert.equal(record.jobsCreated, 1);
      assert.equal(record.spectralRuns, 1);
    }
    if (name === "single-move")
      assert.equal(
        record.jobsCreated,
        1,
        "Only the save-triggered job is counted after catalogue startup drains",
      );
    const pub = (
      await pool.query(
        "select requested_job_id,published_job_id,published_spec_revision::text from project_lint_state where project_id=$1",
        [project.id],
      )
    ).rows[0];
    record.publication = pub;
    record.diagnosticPositionsMatch = diagnostics.items.every((item) => {
      if (item.code !== "review-property-description") return true;
      const property = item.path.split("/").pop();
      if (item.line === undefined || item.line === null)
        return baselineUnpositioned.has(item.path);
      return (
        Number.isInteger(item.line) &&
        saved.content.split("\n")[item.line - 1].includes(`${property}:`)
      );
    });
    record.preexistingUnpositionedAliasPaths = diagnostics.items
      .filter((item) => item.line === undefined || item.line === null)
      .map((item) => item.path);
    assert.equal(record.diagnosticPositionsMatch, true);
    assert.equal(lint.stale, false);
    if (
      [
        "single-move",
        "oas31-move",
        "swagger2-move",
        "p0-integrity-2",
        "p0-integrity-30",
        "p0-integrity-31",
        "p0-shared-neighbor",
      ].includes(name)
    ) {
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Export", exact: true }).click();
      const download = await downloadPromise;
      const downloadPath = await download.path();
      assert.deepEqual(
        publicDocument(readFileSync(downloadPath, "utf8")),
        publicDocument(after.exportYaml),
      );
      record.downloadMatches = true;
      await page
        .getByRole("button", { name: "Code Editor", exact: true })
        .click();
      await page.locator(".ace_editor").waitFor();
      const code = await page.evaluate(() =>
        window.ace.edit(document.querySelector(".ace_editor")).getValue(),
      );
      assert.deepEqual(publicDocument(code), publicDocument(after.exportYaml));
      record.codeEditorMatches = true;
    }
    assert.equal(pub?.published_spec_revision, saved.specRevision);
    record.passed = true;
  } catch (error) {
    record.passed = false;
    record.error = error.message;
  } finally {
    results.push(record);
    writeFileSync(
      `${state.directory}/${resultFile}`,
      JSON.stringify(results, null, 2),
    );
    console.log(
      JSON.stringify({
        scenario: name,
        passed: record.passed,
        puts: record.putRequests,
        jobs: record.jobsCreated,
        spectralRuns: record.spectralRuns,
        statuses: record.statuses,
        error: record.error,
      }),
    );
    await context.close();
  }
}
async function inverseMove(page) {
  await (await nameHandle(page)).press("Alt+ArrowUp");
  await until(
    () =>
      page
        .locator(
          "app-modeling-fields-tree > .fields-tree > app-modeling-field-row input.field-row__name",
        )
        .evaluateAll((inputs) => inputs.map((input) => input.value)),
    (names) => names[0] === "name",
    "first reorder rendered",
  );
  await (await nameHandle(page)).press("Alt+ArrowDown");
  await until(
    () => snapshot(page),
    (current) =>
      current.fields[0].name === "id" && current.fields[1].name === "name",
    "inverse restored property order",
  );
}
try {
  await until(
    () =>
      pool
        .query(
          "select count(*)::int as pending from ruleset_promotions where completed_at is null",
        )
        .then((result) => result.rows[0].pending),
    (count) => count === 0,
    "startup catalogue promotion drained",
  );
  for (const count of [10, 50, 100])
    for (const latency of [0, 200, 800]) {
      await runScenario(`burst-${count}-${latency}`, async ({ page }) => {
        await page.evaluate(() => {
          window.__modelingSwaggerRenders = 0;
          const preview = window.ng.getComponent(
            document.querySelector("app-swagger-preview"),
          );
          const original = preview.render;
          if (typeof original === "function")
            preview.render = function (...args) {
              window.__modelingSwaggerRenders++;
              return original.apply(this, args);
            };
        });
        for (let index = 1; index <= count; index++) {
          await page.evaluate((iteration) => {
            const component = window.ng.getComponent(
              document.querySelector("app-project-modeling-page"),
            );
            const modelId = component.selectedModelId();
            component.models.update((models) =>
              models.map((model) =>
                model.id !== modelId
                  ? model
                  : {
                      ...model,
                      fields: model.fields.map((field) =>
                        field.name === "name"
                          ? { ...field, description: `Burst edit ${iteration}` }
                          : field,
                      ),
                    },
              ),
            );
            component.allowFormSessionExport = true;
            component.bumpSave();
            // Alternate form edits with the existing direct drop-save trigger.
            if (iteration % 2 === 0) component.specPersist.enqueue();
          }, index);
          await sleep(10);
        }
      });
    }
  await runScenario("single-move", async ({ page, inspectDuringDrag }) => {
    await pointerMove(page);
    await inspectDuringDrag();
    await page.mouse.up();
  });
  await runScenario("cancelled", async ({ page, inspectDuringDrag }) => {
    await pointerMove(page, true);
    await inspectDuringDrag();
    await page.mouse.up();
  });
  await runScenario("same-position", async ({ page, inspectDuringDrag }) => {
    await pointerMove(page, false, true);
    await inspectDuringDrag();
    await page.mouse.up();
  });
  await runScenario("ten-rapid", async ({ page }) => {
    for (let index = 0; index < 10; index++)
      await (
        await nameHandle(page)
      ).press(index % 2 === 0 ? "Alt+ArrowUp" : "Alt+ArrowDown");
  });
  await runScenario("move-then-edit", async ({ page }) => {
    await (await nameHandle(page)).press("Alt+ArrowUp");
    const snap = await snapshot(page);
    const field = snap.fields.find((item) => item.name === "name");
    await page
      .locator(`#modeling-field-${snap.selectedModelId}-${field.id}`)
      .fill("displayName");
  });
  await runScenario("move-inverse", async ({ page }) => {
    await inverseMove(page);
  });
  await runScenario("late-ack", async ({ page, project }) => {
    const started = page.waitForRequest(
      (request) =>
        request.method() === "PUT" &&
        request.url().endsWith(`/projects/${project.id}/spec`),
    );
    await (await nameHandle(page)).press("Alt+ArrowUp");
    await started;
    await (await nameHandle(page)).press("Alt+ArrowDown");
  });
  await runScenario("lost-ack-retry", async ({ page }) => {
    await (await nameHandle(page)).press("Alt+ArrowUp");
  });
  await runScenario(
    "stale-precondition",
    async ({ page, project, beforeSpec }) => {
      await api(`/projects/${project.id}/spec`, {
        method: "PUT",
        headers: { "If-Match": beforeSpec.etag },
        body: JSON.stringify({
          content: beforeSpec.content + "\n# concurrent-writer",
          saveRequestId: randomUUID(),
        }),
      });
      await (await nameHandle(page)).press("Alt+ArrowUp");
    },
  );
  await runScenario(
    "oas31-move",
    async ({ page }) => {
      await (await nameHandle(page)).press("Alt+ArrowUp");
    },
    "3.1.0",
  );
  await runScenario(
    "swagger2-move",
    async ({ page }) => {
      await (await nameHandle(page)).press("Alt+ArrowUp");
    },
    "2.0",
  );

  const integrityFixture = (title, version) => {
    const source = sourceFor(title, version);
    const doc = parse(source);
    const schemas =
      version === "2.0" ? doc.definitions : doc.components.schemas;
    schemas.Customer.properties.untouched =
      version === "3.1.0"
        ? {
            type: ["string", "null"],
            default: null,
            example: null,
            const: "SEPA",
            "x-owner": "Payments",
          }
        : {
            properties: { code: { type: "string" } },
            additionalProperties: false,
            "x-owner": "Payments",
          };
    if (version === "3.1.0") {
      schemas.Customer.properties.denied = false;
      schemas.Customer.properties.numeric = {
        type: "number",
        exclusiveMinimum: 0,
      };
    }
    return frontend("yaml").stringify(doc);
  };
  const editDescription = async ({ page }) => {
    const row = page
      .locator(
        "app-modeling-fields-tree > .fields-tree > app-modeling-field-row",
      )
      .nth(1);
    await row.locator('[title="Field details"]').click();
    await page
      .locator("#detail-description")
      .fill("Only this property changed");
    await page.getByRole("button", { name: "Save", exact: true }).click();
  };
  for (const [suffix, version] of [
    ["2", "2.0"],
    ["30", "3.0.3"],
    ["31", "3.1.0"],
  ]) {
    await runScenario(
      `p0-integrity-${suffix}`,
      editDescription,
      version,
      integrityFixture,
    );
  }
  await runScenario(
    "p0-shared-neighbor",
    editDescription,
    "3.1.0",
    (title, version) =>
      sourceFor(title, version) +
      "    Address: &address\n      type: object\n      properties: { city: { type: string } }\n    Home: *address\n    Work: *address\n",
  );
  await runScenario("p0-refused-cycle", async ({ page }) => {
    const applied = await page.evaluate(() => {
      const component = window.ng.getComponent(
        document.querySelector("app-project-modeling-page"),
      );
      return component.applyYamlEditorText(
        "openapi: 3.1.0\ninfo: { title: Recursive API, version: 1.0.0 }\npaths: {}\ncomponents:\n  schemas:\n    Node: &node\n      type: object\n      properties: { self: *node }\n",
      );
    });
    assert.equal(applied, false);
  });

  if (!selectedScenarios || selectedScenarios.includes("p0-retry-identity")) {
    const project = await api("/projects/import", {
      method: "POST",
      body: JSON.stringify({
        content: sourceFor(`Replay API ${randomUUID().slice(0, 8)}`),
      }),
    });
    await until(
      () =>
        pool
          .query(
            "select count(*)::int as pending from ruleset_promotions where target_project_id=$1 and completed_at is null",
            [project.id],
          )
          .then((result) => result.rows[0].pending),
      (count) => count === 0,
      "promotion drained",
    );
    const baseline = await settled(project.id);
    const before = await api(`/projects/${project.id}/spec`);
    const traceOffset = readFileSync(
      `${state.directory}/trace.jsonl`,
      "utf8",
    ).length;
    const identity = randomUUID();
    const request = {
      content: before.content + "\n# idempotent-replay\n",
      saveRequestId: identity,
    };
    const first = await api(`/projects/${project.id}/spec`, {
      method: "PUT",
      headers: { "If-Match": before.etag },
      body: JSON.stringify(request),
    });
    const replay = await api(`/projects/${project.id}/spec`, {
      method: "PUT",
      headers: { "If-Match": before.etag },
      body: JSON.stringify(request),
    });
    assert.deepEqual(replay, first);
    const completed = await settled(project.id);
    const added = completed.filter(
      (job) => !baseline.some((old) => old.id === job.id),
    );
    assert.equal(added.length, 1);
    const saved = await api(`/projects/${project.id}/spec`);
    assert.equal(saved.specRevision, String(Number(before.specRevision) + 1));
    assert.equal(saved.content.trim(), request.content.trim());
    const events = readFileSync(`${state.directory}/trace.jsonl`, "utf8")
      .slice(traceOffset)
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line));
    const runs = events.filter(
      (event) =>
        event.phase === "spectral.run" &&
        event.snapshotHash === added[0].content_hash,
    );
    assert.equal(runs.length, 1);
    results.push({
      scenario: "p0-retry-identity",
      version: "3.0.3",
      passed: true,
      putRequests: 2,
      jobsCreated: 1,
      spectralRuns: 1,
      revisionDelta: 1,
      replayAcknowledgementMatches: true,
    });
    writeFileSync(
      `${state.directory}/${resultFile}`,
      JSON.stringify(results, null, 2),
    );
    console.log(JSON.stringify(results.at(-1)));
  }
} finally {
  await browser.close();
  await pool.end();
}
if (results.some((result) => !result.passed)) process.exitCode = 1;
