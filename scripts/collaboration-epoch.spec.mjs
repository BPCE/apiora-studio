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

async function expiryHost(t) {
  const prior = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const workspaceId = randomUUID();
  const dbName = "modeling_review_" + randomUUID().replaceAll("-", "");
  const source =
    "\uFEFFopenapi: 3.1.0\r\ninfo: {title: Orders, version: 1.0.0}\r\npaths: {}\r\n# 🚀  \r\n";
  const heads = new Map(),
    writes = [];
  const revision = (projectId, content, version) => ({
    content,
    revision: String(version),
    etag: '"' + projectId + ":" + version + '"',
  });
  const port = {
    uuid: randomUUID,
    sha256: (text) => createHash("sha256").update(text).digest("hex"),
    async authorize(scope) {
      assert.equal(scope.workspaceId, workspaceId);
    },
    async read({ projectId }) {
      return heads.get(projectId) ?? revision(projectId, source, 1);
    },
    async save(capture) {
      writes.push(capture);
      const head = revision(
        capture.projectId,
        capture.content,
        Number(capture.expectedRevision) + 1,
      );
      heads.set(capture.projectId, head);
      return head;
    },
  };
  const host = await listen({
    state: {
      dbName,
      bucket: dbName.replaceAll("_", "-"),
      api: "http://127.0.0.1:3107",
    },
    RevisionCoordinator: await coordinator(),
    port,
    verify: (token) => ({
      sub: workspaceId,
      role: "workspace",
      exp: Math.floor(now / 1000) + (token === "short" ? 10 : 300),
    }),
  });
  t.after(async () => {
    destroy();
    await host.stop();
    if (prior === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prior;
  });
  async function open(id, token = "valid", previous) {
    const c = await connect(host.url, token, id, previous);
    await c.next(previous ? "reset" : "joined");
    return c;
  }
  async function pair() {
    const id = randomUUID();
    const [a, b] = await Promise.all([open(id, "short"), open(id)]);
    a.edit(source.length, 0, "# A\r\n");
    await Promise.all([a.next("accepted"), b.next("update")]);
    return { id, a, b };
  }
  return {
    host,
    open,
    pair,
    writes,
    port,
    heads,
    revision,
    source,
    expire: () => {
      now += 11000;
    },
  };
}

for (const count of [1, 6])
  test(
    "expired contributor releases " +
      count +
      " dirty room(s) for explicit recovery",
    async (t) => {
      const { host, open, pair, writes, expire, source } = await expiryHost(t);
      const rooms = await Promise.all(Array.from({ length: count }, pair));
      expire();
      await Promise.all(
        rooms.map(async ({ b }) => {
          b.flush();
          await b.next("expired");
        }),
      );
      assert.equal(writes.length, 0);
      assert.equal(host.usage().rooms, 0);
      for (const { a, b, id } of rooms) {
        const fresh = await open(id, "renewed", a);
        assert.notEqual(fresh.current.epoch, a.current.epoch);
        assert(fresh.source === source && fresh.draft === source + "# A\r\n");
        assert(b.alternatives.some((item) => item.source === fresh.draft));
        fresh.edit(source.length, 0, "# A\r\n# B\r\n");
        await fresh.next("accepted");
        fresh.flush();
        await fresh.next("saved");
      }
      assert.equal(writes.length, count);
      assert(writes.every((c) => c.content === source + "# A\r\n# B\r\n"));
      await host.stop();
      assert.equal(host.usage().rooms, 0);
    },
  );

test("a valid peer cannot extend a contributor deadline by editing", async (t) => {
  const { pair, expire, open, writes } = await expiryHost(t);
  const { id, a, b } = await pair();
  expire();
  b.edit(b.source.length, 0, "# peer\r\n");
  const reply = await b.next();
  assert.equal(reply.type, "expired");
  const fresh = await open(id, "renewed", a);
  assert(fresh.source !== a.source && b.draft === a.source + "# peer\r\n");
  assert.equal(writes.length, 0);
});

test("expiry during deferred authorization prevents dispatch", async (t) => {
  const { pair, expire, port, writes } = await expiryHost(t);
  const { b } = await pair();
  let checks = 0;
  const authorize = port.authorize;
  port.authorize = async (scope) => {
    await authorize(scope);
    if (++checks === 2) expire();
  };
  b.flush();
  await b.next("expired");
  assert(checks >= 2);
  assert.equal(writes.length, 0);
});

for (const lost of [false, true])
  test(
    "in-flight expiry reloads the durable head once, lost response=" + lost,
    async (t) => {
      const { open, port, writes, expire, source } = await expiryHost(t);
      const id = randomUUID(),
        a = await open(id, "short"),
        b = await open(id);
      const intent = a.edit(source.length, 0, "# committed\r\n");
      await Promise.all([a.next("accepted"), b.next("update")]);
      const save = port.save;
      port.save = async (capture) => {
        expire();
        const result = await save(capture);
        if (lost) throw Error("Lost response");
        return result;
      };
      b.flush();
      const event = await b.next("expired");
      assert.equal(event.epoch, intent.epoch);
      assert.equal(event.receipt, lost ? undefined : "2");
      assert.equal(
        lost ? event.request : event.receiptRequest,
        writes[0].saveRequestId,
      );
      assert.equal(b.durable.revision, "1");
      const fresh = await open(id, "renewed", b);
      assert.equal(fresh.source, source + "# committed\r\n");
      assert.equal(fresh.durable.revision, "2");
      fresh.send(intent);
      await closed(fresh);
      assert.equal(writes.length, 1);
    },
  );

test("expiry without a surviving replica frees capacity and only durable content returns", async (t) => {
  const { host, pair, expire, open, source, writes } = await expiryHost(t);
  const { a, b, id } = await pair();
  for (const c of [a, b]) {
    c.ws.close();
    await closed(c);
  }
  expire();
  const limit = performance.now() + 3500;
  while (host.usage().rooms && performance.now() < limit)
    await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(host.usage().rooms, 0);
  assert.equal(host.usage().pending, 0);
  const fresh = await open(id);
  assert.equal(fresh.source, source);
  assert.equal(fresh.draft, undefined);
  assert.equal(writes.length, 0);
});

test("renewed join retains both local and synchronized alternatives across retirement", async (t) => {
  const { pair, expire, open, writes, source } = await expiryHost(t);
  const { a, b, id } = await pair();
  b.edit(b.source.length, 0, "# B\r\n");
  await Promise.all([a.next("update"), b.next("accepted")]);
  expire();
  const fresh = await open(id, "renewed", a);
  assert.notEqual(fresh.current.epoch, a.current.epoch);
  assert.equal(fresh.source, source);
  assert.equal(fresh.draft, source + "# A\r\n");
  assert.equal(fresh.alternatives[0].source, source + "# A\r\n# B\r\n");
  assert.equal(writes.length, 0);
});
