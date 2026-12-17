// Opt-in scenarios for the isolated production build served by angular-performance-audit.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Ruleset sources execute JavaScript. Only accept the reviewed offline fixtures.
const historical = {
  "bpce-business-api":
    "3d05113022d482fbc4440e2fccbea92c5a3a6812a892505876471afcf3e64485",
  "bpce-universal":
    "932e790ffa7e6a4e5ece18995db15f18a6a67046285215e75133283b2a48f439",
  "bpce-main":
    "19130f3322f119a1cc643c8a9b5a4e1fdcb757fb8ed0a27a578d628e96b84da3",
};

export async function runGate({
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
  bundles,
  parse,
}) {
  const failures = [];
  async function scenario(phase, run) {
    const { page, context } = await session();
    try {
      const evidence = await run(page);
      checkpoint({ phase, status: "passed", ...evidence });
    } catch (error) {
      console.error(phase, error.stack?.slice(0, 900));
      failures.push(phase);
      checkpoint({ phase, status: "failed" });
    } finally {
      await context.close();
    }
  }
  const projects = origin + "/workspace/projects";
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const source = `openapi: 3.0.3
info:
  title: Gate ${randomUUID()}
  version: '1.0.0'
paths: {}
components:
  schemas:
    Customer:
      type: object
      properties:
        name: { type: string }
${"# padding\n".repeat(150)}`;
  const importProject = async (content) => {
    const response = await api("/projects/import", "POST", { content });
    assert.equal(response.status, 201);
    return (await response.json()).id;
  };
  const settled = (projectId) =>
    expect
      .poll(
        async () =>
          (
            await db.query(
              "SELECT count(*)::int AS pending FROM ruleset_promotions WHERE target_project_id=$1 AND completed_at IS NULL",
              [projectId],
            )
          ).rows[0].pending,
        { timeout: 90000 },
      )
      .toBe(0);
  const id = await importProject(source);
  await settled(id);
  const path = "/projects/" + id;
  const read = () => json(path + "/spec");
  const first = await read();
  assert.equal(first.content, source);
  const lint = await published(id);
  const diagnosticsFor = async (projectId, summary) =>
    (
      await json(
        "/projects/" +
          projectId +
          "/lint/diagnostics?limit=100&publicationId=" +
          summary.publicationId,
      )
    ).items;
  const issue = (await diagnosticsFor(id, lint)).find((d) =>
    d.path.endsWith("/properties/name"),
  );
  assert.equal(issue.line, 11);
  assert.equal(issue.column, 14);
  const code = async (page) => {
    await button(page, "Code Editor").click();
    await page.locator(".ace_editor").waitFor();
  };
  const panel = async (page) => {
    await page.getByRole("button", { name: /^Linter/ }).click();
    return page.locator("app-project-linter-panel");
  };
  const cursor = async (page, diagnostic, row, column) => {
    const item = page
      .locator("apiora-problem-item")
      .filter({ hasText: diagnostic.path })
      .first();
    await page.evaluate(() =>
      window.ace.edit(document.querySelector(".ace_editor")).navigateFileEnd(),
    );
    await item.click();
    await expect(item.locator("button")).toHaveClass(/highlighted/);
    await expect
      .poll(() =>
        page.evaluate(() => {
          const editor = window.ace.edit(document.querySelector(".ace_editor"));
          const { row, column } = editor.getCursorPosition();
          return [row, column, editor.isRowVisible(row)];
        }),
      )
      .toEqual([row, column, true]);
  };
  for (const step of [
    "info",
    "needs",
    "paths",
    "endpoints",
    "modeling",
    "security",
  ]) {
    await scenario(step, async (page) => {
      const url = projects + "/" + id + "/" + step;
      await page.goto(url);
      await code(page);
      await panel(page);
      await cursor(page, issue, issue.line - 1, issue.column - 1);
      assert.equal(page.url(), url);
      await button(page, "Swagger UI").click();
      await expect(page.locator(".swagger-ui")).toBeVisible();
      await page.goto(url);
      await panel(page);
      await page
        .locator("apiora-problem-item")
        .filter({ hasText: issue.code })
        .first()
        .click();
      await expect(page).toHaveURL(/\/modeling(\?|$)/);
      await expect(
        page.locator('input.field-row__name[title="name"]').first(),
      ).toBeVisible();
      assert.equal((await read()).etag, first.etag);
    });
  }
  await scenario("standalone", async (page) => {
    await page.goto(origin + "/workspace/oas/check");
    await page.locator(".ace_editor").waitFor();
    await page.evaluate(
      (text) =>
        window.ace
          .edit(document.querySelector(".ace_editor"))
          .setValue(text, -1),
      source,
    );
    await page.waitForTimeout(300); // Ace publishes edits after 200 ms.
    await button(page, "Check").click();
    await expect(page.locator("app-oas-check-results")).toContainText(
      issue.code,
      { timeout: 30000 },
    );
  });
  await scenario("immediate standalone check", async (page) => {
    await page.goto(origin + "/workspace/oas/check");
    await page.locator(".ace_editor").waitFor();
    await page.evaluate((text) => {
      window.ace.edit(document.querySelector(".ace_editor")).onPaste(text);
      [...document.querySelectorAll("button")]
        .find((b) => b.textContent.trim() === "Check")
        .click();
    }, source);
    await expect(page.locator("app-oas-check-results")).toContainText(
      issue.code,
      { timeout: 10000 },
    );
  });
  await scenario("lifecycle", async (page) => {
    await page.goto(projects);
    await button(page, "New project").first().click();
    const title = "Lifecycle " + randomUUID();
    await page.locator('[formcontrolname="title"]').fill(title);
    await button(page, "Create").click();
    await page.waitForURL(/\/projects\/[^/]+\/info/);
    const created = new URL(page.url()).pathname.split("/").at(-2);
    const spec = "/projects/" + created + "/spec";
    const before = await json(spec);
    await code(page);
    await button(page, "Import OpenAPI file").click();
    const replacement = source.replace("Gate ", "Replacement ");
    await page.locator(".openapi-import-modal__file-input").setInputFiles({
      name: "gate.yaml",
      mimeType: "application/yaml",
      buffer: Buffer.from(replacement),
    });
    await button(page, "Load in editor").click();
    await expect
      .poll(async () => (await json(spec)).content, { timeout: 15000 })
      .toContain("Replacement ");
    const persisted = await json(spec);
    assert.deepEqual(
      parse(persisted.content).components.schemas,
      parse(replacement).components.schemas,
    );
    assert.notEqual(persisted.etag, before.etag);
    await page.reload();
    await code(page);
    const exported = await download(page);
    await page.goto(projects);
    const card = page
      .locator("article")
      .filter({ hasText: /Lifecycle |Replacement / })
      .filter({ hasText: source.match(/[a-f0-9-]{36}/)[0] });
    await card.getByTitle("Delete project").click();
    await page
      .locator("apiora-modal-footer")
      .getByRole("button", { name: "Delete project" })
      .click();
    await expect(card).toHaveCount(0);
    assert.equal((await api(spec)).status, 404);
    assert.deepEqual(parse(exported), parse(replacement));
    assert.equal(exported, replacement);
  });
  await scenario("historical", async (page) => {
    for (const [slug, hash] of Object.entries(historical)) {
      const bytes = readFileSync(join(bundles, slug + ".json"));
      const { manifest } = JSON.parse(bytes);
      assert.equal(digest(JSON.stringify(manifest)), hash);
      assert.equal(manifest.runtime["@stoplight/spectral-runtime"], "1.1.5");
      await provision("Gate " + slug, "gate-" + slug, { bytes, hash });
    }
    await page.goto(projects + "/" + id + "/info");
    const list = await panel(page);
    let previous = lint;
    const counts = [];
    const publications = [];
    for (const slug of [...Object.keys(historical), "bpce-business-api"]) {
      const name = "Gate " + slug;
      const rule = (await json("/rulesets")).items.find((r) => r.name === name);
      await list.locator(".project-ruleset-picker__trigger").click();
      await page.getByRole("option").filter({ hasText: name }).click();
      await expect
        .poll(async () => (await json(path + "/lint")).rulesetId, {
          timeout: 20000,
        })
        .toBe(rule.id);
      const current = await published(id, previous.publicationId);
      assert.equal(current.rulesetId, rule.id);
      assert.equal(current.quality, "complete");
      const rows = await diagnosticsFor(id, current);
      assert(rows.length > 0);
      await expect(list.locator("apiora-problem-item").first()).toContainText(
        rows[0].code,
      );
      assert.equal(
        (
          await api(
            path + "/lint/diagnostics?publicationId=" + previous.publicationId,
          )
        ).status,
        409,
      );
      const job = (
        await db.query(
          "SELECT j.engine_id,j.spec_revision,j.ruleset_version_id,v.bundle_hash FROM lint_jobs j JOIN ruleset_versions v ON j.ruleset_version_id=v.id WHERE j.id=$1 AND project_id=$2 AND status='succeeded'",
          [current.publicationId, id],
        )
      ).rows[0];
      assert.equal(job.bundle_hash, historical[slug]);
      assert.equal(job.engine_id, state.engineId);
      assert.equal(String(job.spec_revision), String(first.specRevision));
      assert.equal(current.specRevision, String(job.spec_revision));
      assert.equal(job.ruleset_version_id, rule.activeVersionId);
      publications.push(current.publicationId);
      counts.push(current.total);
      previous = current;
    }
    const runs = readFileSync(join(state.directory, "trace.jsonl"), "utf8")
      .trim()
      .split("\n")
      .filter((x) => x.includes('"phase":"piscina.run"'))
      .map((x) => JSON.parse(x));
    const hits = publications.map(
      (id) => runs.find((r) => r.jobId === id)?.cacheHit,
    );
    assert.equal(hits.at(-1), true);
    assert.equal(counts[0], counts.at(-1));
    const jobs = await db.query(
      "SELECT j.id FROM lint_jobs j JOIN ruleset_versions v ON j.ruleset_version_id=v.id WHERE v.bundle_hash=ANY($1::text[]) AND j.status='succeeded'",
      [Object.values(historical)],
    );
    const ids = new Set(jobs.rows.map((row) => row.id));
    assert(
      runs.some((r) => ids.has(r.jobId) && r.cacheHit === false),
      "No cold historical bundle execution",
    );
    return { counts, hits };
  });
  await scenario("source integrity", async (page) => {
    const original =
      source.replace("Gate ", "Integrity ") +
      `# public metadata
x-defaults: &base {enabled: true}
x-copy: *base
x-merged: {<<: *base}
x-folded: >+
  line one
  line two

? "x-note"
: |+
  keep spaces${"  "}

`;
    const created = { id: await importProject(original) };
    const spec = "/projects/" + created.id + "/spec";
    const initial = await json(spec);
    assert.equal(initial.content, original);
    await page.goto(projects + "/" + created.id + "/info");
    await code(page);
    const ace = page.locator(".ace_editor");
    const value = () => ace.evaluate((e) => window.ace.edit(e).getValue());
    await expect.poll(value).toBe(original);
    await ace.evaluate((e) => {
      const a = window.ace.edit(e);
      a.focus();
      a.navigateFileEnd();
    });
    await page.keyboard.insertText("invalid: [");
    await expect.poll(value).toBe(original + "invalid: [");
    await expect(
      page.locator(".openapi-yaml-editor__problem-item").first(),
    ).toBeVisible();
    assert.equal((await json(spec)).etag, initial.etag);
    await ace.evaluate((e) => window.ace.edit(e).undo());
    await expect.poll(value).toBe(original);
    await ace.evaluate((e) => window.ace.edit(e).redo());
    await expect.poll(value).toBe(original + "invalid: [");
    await ace.evaluate((e) => window.ace.edit(e).undo());
    const edited = original.replace(
      "Customer:",
      "Customer:\n      description: Example",
    );
    await ace.evaluate((e, text) => {
      const a = window.ace.edit(e);
      a.selectAll();
      a.onPaste(text);
    }, edited);
    await expect
      .poll(async () => (await json(spec)).content, { timeout: 15000 })
      .toContain("description: Example");
    const saved = await json(spec);
    assert.equal(Number(saved.specRevision), Number(initial.specRevision) + 1);
    await page.reload();
    await code(page);
    const reopened = await download(page);
    assert.deepEqual(parse(reopened), parse(edited));
    assert.equal(reopened, edited);
  });
  await scenario("model and property lifecycle", async (page) => {
    await page.goto(projects + "/" + id + "/modeling");
    await page.getByTitle("Add model", { exact: true }).click();
    const row = page.locator(".modeling-explorer__model-row").first();
    const name = row.locator("input.modeling-explorer__model-name");
    await name.fill("Account");
    await name.press("Tab");
    const schemas = async () =>
      parse((await read()).content).components.schemas;
    await expect
      .poll(async () => Object.keys(await schemas()))
      .toContain("Account");
    await button(page, "Add schema or property").click();
    const property = page.locator("app-modeling-field-row").last();
    await property.locator("input.field-row__name").first().fill("reference");
    await expect
      .poll(async () => (await schemas()).Account.properties?.reference?.type)
      .toBe("string");
    await property.locator(".field-row__icon-btn--danger").first().click();
    await expect
      .poll(async () => (await schemas()).Account.properties?.reference)
      .toBeUndefined();
    await row.locator(".modeling-explorer__delete").click();
    await page
      .locator("apiora-modal-footer")
      .getByRole("button", { name: "Delete model" })
      .click();
    await expect
      .poll(async () => Object.keys(await schemas()))
      .toEqual(["Customer"]);
    assert.deepEqual(
      (await schemas()).Customer,
      parse(source).components.schemas.Customer,
    );
  });
  await scenario("line admission", async () => {
    for (const lines of [19999, 20000, 20001]) {
      const yaml =
        source.replace("Gate ", "Boundary " + lines + " ") +
        "#\n".repeat(lines - source.trimEnd().split("\n").length);
      assert.equal(yaml.split("\n").length - 1, lines);
      const response = await api("/projects/import", "POST", { content: yaml });
      if (lines > 20000) assert.equal(response.status, 400);
      else {
        assert.equal(response.status, 201);
        const projectId = (await response.json()).id;
        // Drain admission fixtures before later scenarios measure publication identity.
        await settled(projectId);
        const saved = await json("/projects/" + projectId + "/spec");
        assert.equal(digest(saved.content), digest(yaml));
      }
    }
  });
  await scenario("schema order", async (page) => {
    const input = source
      .replace("Gate ", "Order ")
      .replace(
        "# padding",
        "    Invoice: { type: object, properties: { amount: { type: number } } }",
      );
    const project = await importProject(input);
    await page.goto(projects + "/" + project + "/modeling");
    const models = page.locator(".modeling-explorer__model-row");
    await expect(models).toHaveCount(2);
    const start = await models.last().locator("button").first().boundingBox();
    const end = await models.first().boundingBox();
    await page.mouse.move(
      start.x + start.width / 2,
      start.y + start.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(start.x + start.width / 2, end.y + 3, { steps: 15 });
    await page.mouse.up();
    const schemas = async () =>
      parse((await json("/projects/" + project + "/spec")).content).components
        .schemas;
    await expect
      .poll(async () => Object.keys(await schemas()))
      .toEqual(["Invoice", "Customer"]);
    assert.deepEqual(await schemas(), parse(input).components.schemas);
    await page.reload();
    await expect(models.first()).toHaveAttribute("aria-label", "Model Invoice");
  });
  await scenario("unsupported schema", async (page) => {
    const input = source
      .replace("Gate ", "Preserve ")
      .replace("3.0.3", "3.1.0")
      .replace("# padding", "    Never: false");
    const project = await importProject(input);
    await page.goto(projects + "/" + project + "/modeling");
    await expect(
      page.getByText(/Unsupported schemas are preserved.*Never/),
    ).toBeVisible();
    await button(page, "Add schema or property").click();
    const field = page
      .locator("app-modeling-field-row")
      .last()
      .locator("input.field-row__name")
      .first();
    await field.fill("reference");
    const schemas = async () =>
      parse((await json("/projects/" + project + "/spec")).content).components
        .schemas;
    await expect
      .poll(async () => (await schemas()).Customer.properties.reference?.type)
      .toBe("string");
    assert.equal((await schemas()).Never, false);
  });
  await scenario("needs and path rename", async (page) => {
    await page.goto(projects + "/" + id + "/needs");
    await page.locator('[formcontrolname="whos"]').fill("Gate reviewers");
    await expect
      .poll(async () =>
        JSON.stringify(parse((await read()).content)["x-apiora-needs"]),
      )
      .toContain("Gate reviewers");
    await page.goto(projects + "/" + id + "/paths");
    await button(page, "Add path").click();
    // Wait for Angular to render the added row before binding a locator to it.
    await expect(page.locator("tbody tr")).toHaveCount(2);
    const last = page.locator("tbody tr").nth(1);
    await last.locator('[formcontrolname="action"]').fill("List accounts");
    const route = last.locator('[formcontrolname="path"]');
    await route.fill("/accounts");
    await route.press("Tab");
    await expect
      .poll(async () => Object.keys(parse((await read()).content).paths))
      .toContain("/accounts");
    await route.fill("/customers");
    await route.press("Tab");
    await expect
      .poll(async () => Object.keys(parse((await read()).content).paths))
      .toEqual(["/customers"]);
    assert.equal(
      parse((await read()).content).paths["/customers"].get.summary,
      "List accounts",
    );

    const rich = source.replace("Gate ", "Rename ").replace(
      "paths: {}",
      `paths:
  /accounts: # keep
    parameters: [{name: id, in: query, schema: {type: string}}]
    x-owner: Accounts
    get: {description: Details, responses: {'200': {description: OK}}, security: []}
    post: {responses: {'201': {description: Created}}, security: [{token: []}]}
    head: {responses: {'204': {description: Empty}}}
  /occupied: {get: {responses: {}}}`,
    );
    const richId = await importProject(rich);
    const spec = "/projects/" + richId + "/spec";
    const original = await json(spec);
    await page.goto(projects + "/" + richId + "/paths");
    const field = page.locator('[formcontrolname="path"]').first();
    await expect(field).toHaveValue("/accounts");
    await field.fill("/occupied");
    await field.press("Tab");
    await expect(field).toHaveValue("/accounts");
    assert.equal((await json(spec)).etag, original.etag);
    await field.fill("/customers");
    await field.press("Tab");
    await expect(page.locator('[formcontrolname="path"]').nth(1)).toHaveValue(
      "/customers",
    );
    const expected = rich.replace("/accounts:", '"/customers":');
    await expect.poll(async () => (await json(spec)).content).toBe(expected);
    await page.reload();
    await expect(field).toHaveValue("/customers");
    await code(page);
    assert.equal(await download(page), expected);
  });
  await scenario("endpoint lifecycle", async (page) => {
    const endpointId = await importProject(
      source
        .replace("Gate ", "Endpoints ")
        .replace(
          "paths: {}",
          "paths:\n  /customers:\n    get:\n      summary: Get customers\n      responses: {'200': {description: OK}}",
        ),
    );
    await page.goto(projects + "/" + endpointId + "/endpoints");
    await page.getByPlaceholder("e.g. List users").fill("List accounts");
    const operation = page.getByPlaceholder("e.g. listUsers");
    await operation.fill("listAccounts");
    const stored = async () =>
      JSON.stringify(
        parse((await json("/projects/" + endpointId + "/spec")).content)[
          "x-apiora-endpoints"
        ] ?? {},
      );
    await expect.poll(stored).toContain("listAccounts");
    await operation.fill("findAccounts");
    await expect.poll(stored).toContain("findAccounts");
    await page.reload();
    await expect(operation).toHaveValue("findAccounts");
    await button(page, "Delete endpoint").click();
    await page
      .locator("app-confirm-dialog")
      .getByRole("button", { name: "Delete endpoint" })
      .click();
    await expect.poll(stored).not.toContain("findAccounts");
    await expect(page.getByText("No endpoints yet").first()).toBeVisible();
  });
  await scenario("recursive pointer", async (page) => {
    const linked = source.replace("Gate ", "Links ").replace(
      "# padding",
      `    Link:
      type: object
      properties:
        owner:
          $ref: '#/components/schemas/Customer'
        child:
          $ref: '#/components/schemas/Link'`,
    );
    const linkedId = await importProject(linked);
    await settled(linkedId);
    const items = await diagnosticsFor(linkedId, await published(linkedId));
    const indirect = items.find(
      (d) => !d.line && d.path.endsWith("/owner/properties/name"),
    );
    assert(indirect, "missing pointer-only reference diagnostic");
    await page.goto(projects + "/" + linkedId + "/info");
    await code(page);
    await panel(page);
    await cursor(page, indirect, 10, 0);
    await page.evaluate(() => {
      const editor = window.ace.edit(document.querySelector(".ace_editor"));
      editor.navigateFileStart();
      editor.insert("# first\n");
      editor.insert("# second\n");
    });
    await cursor(page, indirect, 12, 0);
    await expect
      .poll(async () => (await json("/projects/" + linkedId + "/spec")).content)
      .toContain("# second");
  });
  await scenario("pending save", async (page) => {
    const editedId = await importProject(source.replace("Gate ", "Pending "));
    await settled(editedId);
    const previous = await published(editedId);
    const spec = "/projects/" + editedId + "/spec";
    const initial = await json(spec);
    const prefix = "# inserted before lint target\n";
    let pending = false;
    const resume = Promise.withResolvers();
    await page.route("**" + spec, async (route) => {
      if (route.request().method() === "PUT") {
        pending = true;
        await resume.promise;
      }
      await route.continue();
    });
    await page.goto(projects + "/" + editedId + "/info");
    await code(page);
    const list = await panel(page);
    const item = list.locator("apiora-problem-item").first();
    await item.waitFor();
    let staleRow;
    try {
      await page.evaluate((text) => {
        const a = window.ace.edit(document.querySelector(".ace_editor"));
        a.navigateFileStart();
        a.onPaste(text);
      }, prefix);
      await expect.poll(() => pending, { timeout: 8000 }).toBe(true);
      if (await item.isVisible()) {
        await item.click();
        staleRow = await page.evaluate(
          () =>
            window.ace
              .edit(document.querySelector(".ace_editor"))
              .getCursorPosition().row,
        );
      }
      await page
        .getByText("Needs", { exact: true })
        .first()
        .click({ noWaitAfter: true });
    } finally {
      resume.resolve();
    }
    await expect(page).toHaveURL(/\/needs$/);
    const latest = await published(editedId, previous.publicationId);
    const saved = await json(spec);
    assert.equal(Number(saved.specRevision), Number(initial.specRevision) + 1);
    assert.equal(
      (
        await api(
          "/projects/" +
            editedId +
            "/lint/diagnostics?publicationId=" +
            previous.publicationId,
        )
      ).status,
      409,
    );
    assert(!latest.stale);
    await page.goto(projects + "/" + id + "/info");
    await code(page);
    await expect
      .poll(() =>
        page
          .locator(".ace_editor")
          .evaluate((e) => window.ace.edit(e).getValue()),
      )
      .toContain("Gate ");
    assert.equal((await json(spec)).etag, saved.etag);
    await page.goto(projects + "/" + editedId + "/info");
    await code(page);
    await panel(page);
    const fresh = (await diagnosticsFor(editedId, latest)).find(
      (d) => d.path === issue.path,
    );
    const displayed = await page
      .locator(".ace_editor")
      .evaluate((e) => window.ace.edit(e).getValue());
    const row = displayed
      .split("\n")
      .findIndex((line) => line.trimStart().startsWith("name:"));
    assert(row >= 0);
    await cursor(page, fresh, row, fresh.column - 1);
    assert.equal(fresh.line, row + 1);
    assert(
      staleRow === undefined || staleRow === 11,
      "previous diagnostic targeted Ace row " +
        staleRow +
        " after source moved to row 11",
    );
  });
  await scenario("local path references", async (page) => {
    const linked = source
      .replace("Gate ", "Pointers ")
      .replace(
        "paths: {}",
        `paths:
  /accounts:
    get: {responses: {'200': {description: OK}}}
  /secondary: {$ref: '#/paths/~1accounts'} # keep
x-note: '#/paths/~1accounts'`,
      )
      .replace(
        "  schemas:",
        "  links:\n    customer: {operationRef: '#/paths/~1accounts/get'}\n  schemas:",
      );
    const project = await importProject(linked);
    const spec = "/projects/" + project + "/spec";
    const original = await json(spec);
    await page.goto(projects + "/" + project + "/paths");
    const field = page.locator('[formcontrolname="path"]').first();
    await expect(field).toHaveValue("/accounts");
    await field.fill("/customers");
    await field.press("Tab");
    const expected = linked
      .replace("/accounts:", '"/customers":')
      .replace("'#/paths/~1accounts'", '"#/paths/~1customers"')
      .replace("'#/paths/~1accounts/get'", '"#/paths/~1customers/get"');
    await expect.poll(async () => (await json(spec)).content).toBe(expected);
    assert.equal(
      Number((await json(spec)).specRevision),
      Number(original.specRevision) + 1,
    );
    await page.reload();
    await code(page);
    assert.equal(await download(page), expected);

    const protectedSource = linked
      .replace("Pointers ", "Shared ")
      .replace(
        "  /secondary: {$ref: '#/paths/~1accounts'} # keep",
        "  /secondary: &shared {$ref: '#/paths/~1accounts'}\n  /alias: *shared",
      );
    const protectedId = await importProject(protectedSource);
    const protectedSpec = "/projects/" + protectedId + "/spec";
    const before = await json(protectedSpec);
    const writes = [];
    page.on("request", (request) => {
      if (request.method() === "PUT" && request.url().endsWith(protectedSpec))
        writes.push(request.method());
    });
    await page.goto(projects + "/" + protectedId + "/paths");
    await expect(field).toHaveValue("/accounts");
    await field.fill("/customers");
    await field.press("Tab");
    await expect(field).toHaveValue("/accounts");
    await code(page);
    assert.equal(await download(page), protectedSource);
    await page.getByText("Needs", { exact: true }).first().click();
    await expect(page).toHaveURL(/\/needs$/);
    const after = await json(protectedSpec);
    assert.equal(after.etag, before.etag);
    assert.equal(after.content, protectedSource);
    assert.deepEqual(writes, []);
  });
  assert.deepEqual(failures, []);
}
