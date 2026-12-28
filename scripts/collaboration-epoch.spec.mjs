import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { closed, connect, destroy } from "./collaboration-transport-live.mjs";
import { listen } from "./collaboration-transport.mjs";

// Exercise the real isolated core without exporting it from the production package.
async function coordinator() {
  const frontend = createRequire(
    new URL("../apps/frontend/package.json", import.meta.url),
  );
  const spec = createRequire(
    new URL("../packages/studio-spec/package.json", import.meta.url),
  );
  const { build } = createRequire(
    frontend.resolve("@angular/build/package.json"),
  )("esbuild");
  const directory = mkdtempSync(join(tmpdir(), "epoch-test-"));
  const outfile = join(directory, "core.cjs");
  const yjs = spec.resolve("yjs");
  try {
    await build({
      entryPoints: [
        join(
          import.meta.dirname,
          "../packages/studio-spec/src/collaboration/revision-coordinator.ts",
        ),
      ],
      outfile,
      bundle: true,
      platform: "node",
      format: "cjs",
      alias: { yjs },
      external: [yjs],
    });
    return spec(outfile).RevisionCoordinator;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("failed initialization releases its slot and retired acceptance cannot cross epochs", async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  const listeners = [];
  t.after(async () => {
    destroy();
    for (const host of listeners) await host.stop();
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  const RevisionCoordinator = await coordinator();
  const workspaceId = randomUUID(),
    project = randomUUID();
  const dbName = "modeling_review_" + randomUUID().replaceAll("-", "");
  const source =
    "openapi: 3.1.0\ninfo: {title: Orders, version: 1.0.0}\npaths: {}\n";
  const head = (content, revision) => ({
    content,
    revision,
    etag: '"' + project + ":" + revision + '"',
  });
  let durable = head(source, "1"),
    reads = 0,
    writes = 0;
  const port = {
    uuid: randomUUID,
    sha256: (value) => createHash("sha256").update(value).digest("hex"),
    async authorize(scope) {
      assert.equal(scope.workspaceId, workspaceId);
      assert.equal(scope.projectId, project);
    },
    async read() {
      if (++reads === 1) throw Error("Unavailable snapshot");
      return durable;
    },
    async save(capture) {
      writes++;
      durable = head(capture.content, "2");
      return durable;
    },
  };
  async function start() {
    const host = await listen({
      state: {
        dbName,
        bucket: dbName.replaceAll("_", "-"),
        api: "http://127.0.0.1:3107",
      },
      verify: () => ({
        sub: workspaceId,
        role: "workspace",
        exp: Math.floor(Date.now() / 1000) + 60,
      }),
      RevisionCoordinator,
      port,
    });
    listeners.push(host);
    return host;
  }
  const original = await start();
  await closed(await connect(original.url, "test", project));
  await tick();
  assert.equal(reads, 1);
  assert.equal(original.usage().rooms, 0);
  assert.equal(original.usage().pending, 0);
  const author = await connect(original.url, "test", project);
  await author.next("joined");
  const intent = author.edit(0, 0, "# accepted once\n");
  await author.next("accepted");
  author.flush();
  const saved = await author.next("saved");
  const [retired] = await original.stop();
  assert.equal(retired.receipt.capture.epoch, intent.epoch);
  assert.equal(retired.receipt.capture.saveRequestId, saved.request);
  const next = await start();
  const recovered = await connect(next.url, "test", project, author);
  const reset = await recovered.next("reset");
  assert.notEqual(reset.epoch, intent.epoch);
  assert.equal(recovered.source, "# accepted once\n" + source);
  recovered.send(intent);
  await closed(recovered);
  const observer = await connect(next.url, "test", project);
  await observer.next("joined");
  assert.equal(observer.source, recovered.source);
  const [current] = await next.stop();
  assert.equal(current.sequence, 0);
  assert.equal(current.receipt, undefined);
  assert.equal(writes, 1);
});
