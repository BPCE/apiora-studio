import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";

// Run through paths-review-live against the same disposable project API and worker.
export async function pathsNavigation({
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
}) {
  const needs =
    "x-apiora-needs: { apioraNeedsVersion: 1, whos: Reviewers, whats: [] }\n";
  const fixtures = [
    { lines: 20000, metadata: false },
    { lines: 19999, metadata: true },
    { lines: 10000, metadata: false },
    { lines: 10000, metadata: true, wide: true },
    { lines: 10000, metadata: true, journey: true },
    { lines: 100, metadata: true, journey: true },
  ];
  for (const { lines, metadata, wide, journey } of fixtures) {
    const prefix = sourceFor("3.1.0") + (metadata ? needs : "");
    const padding = lines - prefix.split("\n").length + 1;
    let source = prefix + "# padding\n".repeat(padding);
    if (wide) source = source.slice(0, -1).padEnd(499999, "a") + "\n";
    assert.equal(source.split("\n").length - 1, lines);
    const { id } = await api("/projects/import", {
      method: "POST",
      body: JSON.stringify({ content: source }),
    });
    const url = "/projects/" + id;
    await until(
      async () =>
        (
          await pool.query(
            "select id from ruleset_promotions where target_project_id=$1 and completed_at is null",
            [id],
          )
        ).rowCount,
      (n) => n === 0,
      "initial promotion",
    );
    const baseline = await settled(id);
    const context = await browser.newContext({
      viewport: { width: 1440, height: 950 },
    });
    const page = await context.newPage();
    const errors = [],
      puts = [],
      responses = [],
      timings = [];
    let expectedDialog;
    let unexpected;
    const failure = new Promise((_, reject) => {
      unexpected = reject;
    });
    page.on("dialog", (dialog) => {
      if (
        expectedDialog &&
        dialog.type() === expectedDialog.type &&
        dialog.message().includes(expectedDialog.text)
      ) {
        expectedDialog.resolve(dialog);
        expectedDialog = undefined;
        return;
      }
      unexpected(
        Error(
          "Unexpected " +
            dialog.type() +
            " on " +
            new URL(page.url()).pathname.split("/").at(-1),
        ),
      );
    });
    page.on("pageerror", (error) => errors.push(error.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const spec = () => api(url + "/spec");
    const lint = () => api(url + "/lint");
    const snapshot = () =>
      page.evaluate(() => {
        const host = window.ng.getComponent(
          document.querySelector(
            "app-project-paths-page,app-project-needs-page",
          ),
        );
        const session = host.specSession,
          id = host.projectId;
        return {
          entry: session.get(id),
          revision: session.getRevision(),
          draft: session.recoveryDraft(id),
          oversize: session.hasOversizedDraft(id),
          preview: Object.keys(host.previewSpec().paths),
          blocking: window.longTasks.reduce(
            (sum, t) => sum + Math.max(0, t - 50),
            0,
          ),
        };
      });
    async function navigate(step) {
      const start = performance.now();
      await page
        .locator('a.apiora-step-nav-link[href$="/' + step + '"]')
        .click();
      await page.waitForURL("**/" + step);
      await page.waitForFunction((step) => {
        const el = document.querySelector("app-project-" + step + "-page");
        const host = el && window.ng.getComponent(el);
        return host && !host.loading?.();
      }, step);
      if (step === "paths") await page.locator("tbody tr").first().waitFor();
      return performance.now() - start;
    }
    async function run() {
      await context.addInitScript((token) => {
        if (location.href === "about:blank") return;
        sessionStorage.setItem("apiora.workspace.token", token);
        window.longTasks = [];
        new PerformanceObserver((list) =>
          window.longTasks.push(...list.getEntries().map((t) => t.duration)),
        ).observe({ type: "longtask" });
      }, state.token);
      await context.route("http://localhost:3000/**", async (route) => {
        const req = route.request(),
          u = new URL(req.url());
        const put = req.method() === "PUT" && u.pathname.endsWith("/spec");
        if (put) puts.push(req.postDataJSON().content);
        const reply = await route.fetch({
          url: state.api + u.pathname + u.search,
        });
        if (put)
          responses.push({ status: reply.status(), at: performance.now() });
        await route.fulfill({ response: reply });
      });
      await page.goto(frontendUrl + "/workspace/projects/" + id + "/needs");
      await page.waitForFunction(() => {
        const el = document.querySelector("app-project-needs-page");
        return el && !window.ng.getComponent(el).loading();
      });
      const initial = await spec();
      assert.equal(initial.content, source);
      const offset = readFileSync(
        state.directory + "/trace.jsonl",
        "utf8",
      ).length;
      await navigate("paths");
      const original = parse(source);
      let head = initial;
      let current = await lint();
      for (let index = 0; index < (journey ? 2 : 1); index++) {
        const before = await snapshot();
        const started = performance.now();
        await move(page, 0, 2);
        const drag = performance.now() - started;
        const moved = await snapshot();
        assert(moved.revision > before.revision);
        assert.equal(moved.oversize, false);
        const expected =
          index === 0
            ? ["/payments", "/customers", "/accounts"]
            : ["/customers", "/payments", "/accounts"];
        assert.deepEqual(
          Object.keys(parse(moved.entry.exportYaml).paths),
          expected,
        );
        assert.deepEqual(moved.preview, expected);
        assert.deepEqual(parse(moved.entry.persistedYaml), original);
        const waitPublished = () =>
          until(
            lint,
            (l) =>
              !l.stale &&
              l.status === "succeeded" &&
              l.publicationId !== current.publicationId,
            "new publication",
          );
        if (metadata && !journey) await waitPublished();
        if (journey && index === 1) await navigate("modeling");
        const toNeeds = await navigate("needs");
        const hydrated = await snapshot();
        const toPaths = await navigate("paths");
        const back = await snapshot();
        for (const state of [hydrated, back]) {
          assert.equal(state.oversize, false);
          assert.equal(state.draft, undefined);
          assert(
            state.entry.persistedYaml === moved.entry.persistedYaml,
            "hydration replaced the complete source",
          );
          assert(
            state.entry.exportYaml === moved.entry.exportYaml,
            "hydration replaced the public source",
          );
        }
        assert.deepEqual(back.preview, expected);
        const saved = await spec();
        assert.equal(
          BigInt(saved.specRevision),
          BigInt(head.specRevision) + 1n,
        );
        assert.notEqual(saved.etag, head.etag);
        assert(
          saved.content === moved.entry.persistedYaml &&
            puts[index] === saved.content,
          "incorrect save payload",
        );
        assert.equal(responses[index].status, 200);
        current = await waitPublished();
        assert.equal(current.specRevision, saved.specRevision);
        head = saved;
        timings.push({
          drag,
          toNeeds,
          toPaths,
          ack: responses[index].at - started,
          blocking: back.blocking - before.blocking,
        });
      }
      const added = (await settled(id)).filter(
        (job) => !baseline.some((old) => old.id === job.id),
      );
      assert.equal(added.length, timings.length);
      assert.equal(puts.length, added.length);
      assert.equal(added.at(-1).id, current.publicationId);
      const events = readFileSync(state.directory + "/trace.jsonl", "utf8")
        .slice(offset)
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line));
      for (const job of added) {
        assert.equal(job.status, "succeeded");
        assert.equal(
          events.filter(
            (e) =>
              e.phase === "spectral.run" && e.snapshotHash === job.content_hash,
          ).length,
          1,
        );
      }
      if (journey) {
        for (const step of ["info", "security", "endpoints", "needs"])
          await navigate(step);
        const owners = page.locator('[formcontrolname="whos"]');
        assert.equal(await owners.inputValue(), "Reviewers");
        await owners.fill("Design reviewers");
        head = await until(
          spec,
          (s) =>
            parse(s.content)["x-apiora-needs"]?.whos === "Design reviewers",
          "intentional Needs edit",
        );
        await navigate("paths");
        await button("Code Editor").click();
        await page.locator(".ace_line").first().waitFor();
        const read = () =>
          page
            .locator(".ace_editor")
            .evaluate((el) => window.ace.edit(el).getValue());
        const write = (text) =>
          page
            .locator(".ace_editor")
            .evaluate(
              (el, text) => window.ace.edit(el).setValue(text, -1),
              text,
            );
        const updated = (await read()).replace(
          "List customers",
          "Read customers",
        );
        assert(updated.includes("Read customers"));
        await write(updated);
        head = await until(
          spec,
          (s) => s.content.includes("Read customers"),
          "public edit",
        );
        assert.equal(
          parse(head.content)["x-apiora-needs"].whos,
          "Design reviewers",
        );
        await navigate("needs");
        assert.equal(await owners.inputValue(), "Design reviewers");
        await navigate("paths");
        await button("Code Editor").click();
        await page.locator(".ace_line").first().waitFor();
        assert((await read()) === updated, "stale editor source");
        const finalLint = await until(
          lint,
          (l) =>
            l.status === "succeeded" &&
            !l.stale &&
            l.specRevision === head.specRevision,
          "editor publication",
        );
        const done = await settled(id);
        assert.equal(puts.length, added.length + 2);
        assert.equal(done.length, baseline.length + puts.length);
        assert.equal(finalLint.publicationId, done.at(-1).id);
        const draft = updated + "# draft\n".repeat(20001);
        await write(draft);
        const download = button("Download unsaved draft");
        await download.waitFor();
        const expectPrompt = (type, text) =>
          new Promise((resolve) => {
            expectedDialog = { type, text, resolve };
          });
        const exit = expectPrompt("confirm", "Download unsaved draft");
        const click = page
          .locator('a.apiora-step-nav-link[href$="/needs"]')
          .click();
        const warning = await Promise.race([
          exit,
          page.waitForTimeout(5000).then(() => {
            throw Error("Missing draft guard");
          }),
        ]);
        await warning.dismiss();
        await click;
        const reload = expectPrompt("beforeunload", "");
        await page.evaluate(() => {
          setTimeout(() => location.reload(), 0);
        });
        const unloading = await Promise.race([
          reload,
          page.waitForTimeout(5000).then(() => {
            throw Error("Missing reload guard");
          }),
        ]);
        await unloading.dismiss();
        const pending = page.waitForEvent("download");
        await download.click();
        assert(
          readFileSync(await (await pending).path(), "utf8") === draft,
          "incomplete draft",
        );
        assert((await read()) === draft);
        assert.equal((await spec()).etag, head.etag);
        assert.equal(puts.length, added.length + 2);
        assert.equal((await settled(id)).length, done.length);
      }
      assert.deepEqual(errors, []);
      results.push({
        name: "paths-navigation",
        lines,
        metadata,
        units: source.length,
        timings,
        passed: true,
      });
    }
    try {
      await Promise.race([run(), failure]);
    } finally {
      await context.close();
    }
  }
}
