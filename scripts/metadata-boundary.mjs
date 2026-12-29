import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

export async function checkMetadataBoundary({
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
}) {
  for (const protectedSource of [false, true]) {
    const title = randomUUID();
    const header = [
      "openapi: 3.1.0",
      "info:",
      "  title: " + title,
      "  version: 1.0.0",
      "  description: Local 🚀",
      "paths: {}",
      "components:",
      "  schemas:",
      "    Key: &key {type: string}",
    ];
    const privateBlock = protectedSource
      ? "x-apiora-custom: {note: 'retained 🚀'} # private\n"
      : "";
    const visible =
      header.join("\n") +
      "\n" +
      "# padding\n".repeat(20000 - header.length - Number(protectedSource));
    const source = visible + privateBlock;
    const row = { lines: 20000, protectedSource };
    const { id, saved } = await admission(source, row);
    assert.equal(saved.content, source);
    const counts = async () =>
      (
        await db.query(
          "SELECT (SELECT count(*)::int FROM project_spec_revisions WHERE project_id=$1) revisions,(SELECT count(*)::int FROM lint_jobs WHERE project_id=$1) jobs,count(*)::int promotions,count(*) filter(where completed_at is null)::int pending FROM ruleset_promotions WHERE target_project_id=$1",
          [id],
        )
      ).rows[0];
    await expect
      .poll(async () => (await counts()).pending, { timeout: 90000 })
      .toBe(0);
    const lint = await published(id);
    const before = await counts();
    const s = await session(),
      { page, context, traffic } = s;
    try {
      await open(page, id);
      await button(page, "Code Editor").click();
      await page.locator(".ace_line").first().waitFor();
      const read = () =>
        page.evaluate(() =>
          window.ace.edit(document.querySelector(".ace_editor")).getValue(),
        );
      assert((await read()) === visible);
      await page.evaluate(() => {
        const e = window.ace.edit(document.querySelector(".ace_editor"));
        e.gotoLine(3, 9);
        e.focus();
      });
      if (protectedSource) {
        await page.keyboard.press("ControlOrMeta+Home");
        await page.keyboard.press("Enter");
        await button(page, "Download unsaved draft").waitFor();
        const downloadDraft = page.waitForEvent("download");
        await button(page, "Download unsaved draft").click();
        const draft = readFileSync(await (await downloadDraft).path(), "utf8");
        assert(draft === "\n" + source);
        await page.evaluate(() =>
          window.ace.edit(document.querySelector(".ace_editor")).focus(),
        );
        assert.deepEqual(await counts(), before);
        assert.equal(traffic.filter((x) => x.method === "PUT").length, 0);
        const unchanged = await json("/projects/" + id + "/spec");
        assert(unchanged.content === source);
        assert.equal(unchanged.specRevision, saved.specRevision);
        assert.equal(unchanged.etag, saved.etag);
        await page.keyboard.press("Backspace");
      }
      const start = performance.now();
      const ack = page.waitForResponse(
        (r) => r.request().method() === "PUT" && r.url().endsWith("/spec"),
      );
      await page.evaluate(() => {
        const e = window.ace.edit(document.querySelector(".ace_editor"));
        e.gotoLine(3, 9);
        e.focus();
      });
      row.key = await measure(s, () => page.keyboard.press("a"));
      const expected = visible.replace(title, "a" + title);
      assert((await read()) === expected);
      assert((await ack).ok());
      row.ack = performance.now() - start;
      await published(id, lint.publicationId);
      assert(
        (await json("/projects/" + id + "/spec")).content ===
          expected + privateBlock,
      );
      assert((await download(page)) === expected);
      const after = await counts();
      assert.equal(after.jobs, before.jobs + 1);
      assert.equal(after.revisions, before.revisions + 1);
      checkpoint(row);
    } finally {
      await context.close();
    }
  }
}
