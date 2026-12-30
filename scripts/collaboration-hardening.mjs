// Called only by the disposable revision probe with --expose-gc.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  setTimeout as delay,
  setImmediate as tick,
} from "node:timers/promises";
import WebSocket from "ws";
import { connect, closed, destroy } from "./collaboration-transport-live.mjs";
import { listen, origin } from "./collaboration-transport.mjs";

function certificates() {
  const cwd = mkdtempSync(join(tmpdir(), "review-ca-"));
  try {
    const run = (...args) =>
      execFileSync("openssl", args, { cwd, stdio: "ignore" });
    const read = (file) => readFileSync(join(cwd, file));
    const key = ["-newkey", "rsa:2048", "-nodes", "-sha256"];
    run(
      "req",
      "-x509",
      ...key,
      "-days",
      "1",
      "-subj",
      "/CN=Disposable Review CA",
      "-addext",
      "basicConstraints=critical,CA:TRUE",
      "-keyout",
      "ca.key",
      "-out",
      "ca.pem",
    );
    run(
      "req",
      "-new",
      ...key,
      "-subj",
      "/CN=Review",
      "-keyout",
      "server.key",
      "-out",
      "request",
    );
    writeFileSync(
      join(cwd, "extensions"),
      "subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n",
    );
    run(
      "x509",
      "-req",
      "-days",
      "1",
      "-in",
      "request",
      "-CA",
      "ca.pem",
      "-CAkey",
      "ca.key",
      "-CAcreateserial",
      "-extfile",
      "extensions",
      "-out",
      "cert.pem",
    );
    return {
      ca: read("ca.pem"),
      cert: read("cert.pem"),
      key: read("server.key"),
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function fixture(title, metadata) {
  const rows = [
    "openapi: 3.1.0",
    "info:",
    "  title: " + title,
    "  version: 1.0.0",
    "  description: |-",
    "    Local 🚀",
    "    preserved  ",
    "paths:",
  ];
  for (let i = 0; i < 800; i++)
    rows.push(
      "  /item" + i + ":",
      "    get:",
      "      operationId: read" + i,
      "      responses:",
      "        '200':",
      "          description: >-",
      "            Read item",
      "            " + i,
    );
  rows.push("components:", "  schemas:", "    Key: &key {type: string}");
  for (let i = 0; i < 1400; i++)
    rows.push(
      "    Item" + i + ":",
      "      type: object",
      "      properties:",
      i < 12 ? "        key: *key" : "        key: {type: string}",
      "        next:",
      "          $ref: '#/components/schemas/Item" + (i ^ 1) + "'",
      "        self:",
      "          $ref: '#/components/schemas/Item" + i + "'",
    );
  if (metadata)
    rows.push(
      "x-apiora-custom:",
      ...Array.from({ length: 2000 }, (_, i) => "  field" + i + ": 'note 🚀'"),
    );
  while (rows.length < 20000) rows.push("# padding");
  const source = rows.map((line, i) => line + (i % 3 ? "\n" : "\r\n")).join("");
  assert(rows.length === 20000 && source.length <= 500000);
  return source;
}

async function recovery(ctx, second) {
  const { scope, state, verify, jwt, read, rest } = ctx;
  const host = await listen(ctx);
  try {
    const { url } = host,
      { token } = state,
      { projectId: id } = scope;
    assert(!new URL(url).search);
    for (const [parameters, reason] of [
      [{}, /certificate|issuer/i],
      [{ ca: ctx.tls.ca, servername: "wrong.invalid" }, /hostname|altnames/i],
      [
        { ca: ctx.tls.ca, origin: "https://invalid.example" },
        /socket hang up|reset/i,
      ],
    ]) {
      const socket = new WebSocket(url, { origin, ...parameters });
      await assert.rejects(
        once(socket, "open", { signal: AbortSignal.timeout(5000) }),
        reason,
      );
    }
    const idle = new WebSocket(url, { origin, ca: ctx.tls.ca });
    await once(idle, "open");
    await closed({ ws: idle });
    const open = async (previous, type = "joined") => {
      const c = await connect(url, token, id, previous, ctx.tls.ca);
      await c.next(type);
      return c;
    };
    await closed(
      await connect(url, token, second.projectId, undefined, ctx.tls.ca),
    );
    const [a, b] = await Promise.all([open(), open()]);
    const base = a.source;
    const first = a.edit(0, 0, "# one\n");
    const next = a.edit(0, 0, "# two\n");
    const last = a.edit(0, 0, "# three\n");
    assert.equal(next.dependsOn, first.id);
    assert.equal(last.dependsOn, next.id);
    await b.next("update");
    a.ws.terminate();
    await closed(a);
    b.edit(0, 0, "# remote\n");
    await b.next("accepted");
    const incompatible = await open({
      ...a,
      intentions: [{ ...first, insert: "different" }, next, last],
    });
    assert(
      !incompatible.accepted.has(first.id) &&
        incompatible.intentions.length === 3,
    );
    incompatible.ws.terminate();
    const resumed = await open(a);
    assert(resumed.accepted.has(first.id));
    assert.deepEqual(resumed.intentions, [next, last]);
    assert(
      resumed.source === "# remote\n# one\n" + base &&
        resumed.draft === "# three\n# two\n# one\n" + base,
    );
    assert(resumed.base.source === base && resumed.alternatives.length === 1);
    resumed.send(first);
    await resumed.next("refused");
    const reordered = await open(resumed);
    reordered.send(last);
    await closed(reordered);
    const rejected = await open();
    rejected.edit(
      base.indexOf("x-apiora-") + rejected.source.length - base.length,
      1,
      "y",
    );
    rejected.edit(0, 0, "# dependent\n");
    rejected.edit(0, 0, "# last\n");
    await rejected.next("refused");
    const retry = await open(rejected);
    assert(
      retry.intentions.length === 3 &&
        retry.draft === rejected.draft &&
        retry.source === b.source,
    );
    const { sub, role } = verify(token);
    const expiring = await connect(
      url,
      jwt.sign({ sub, role }, { expiresIn: 2 }),
      id,
      retry,
      ctx.tls.ca,
    );
    await expiring.next("joined");
    await closed(expiring);
    assert(
      expiring.draft === rejected.draft && expiring.intentions.length === 3,
    );
    const durable = await read(scope);
    const newer = await rest(scope, durable, durable.content + "# external\n");
    // Explicit rejoin after an external head invalidates the old room.
    const obsolete = await connect(url, token, id, expiring, ctx.tls.ca);
    await closed(obsolete);
    const reset = await open(expiring, "reset");
    assert(
      reset.source === newer.content &&
        reset.current.epoch !== expiring.current.epoch,
    );
    assert(
      reset.draft === rejected.draft &&
        reset.intentions.length === 3 &&
        reset.alternatives.some((x) => x.source === retry.source),
    );
    assert(reset.durable.etag === newer.etag);
    console.log("WSS and three pending intentions passed");
  } finally {
    await host.stop();
    destroy();
  }
}

function memory() {
  const { heapUsed, rss, external } = process.memoryUsage();
  assert(
    rss < 1024 * 1024 * 1024 && heapUsed < 512 * 1024 * 1024,
    "Local stop threshold reached",
  );
  return {
    heapUsed,
    rss,
    external,
    timers: process.getActiveResourcesInfo().filter((v) => v === "Timeout")
      .length,
  };
}

async function cycle(ctx, index, track) {
  const { scope, state } = ctx;
  const mode = index % 10;
  const reached = Promise.withResolvers(),
    resume = Promise.withResolvers();
  const port = {
    ...ctx.port,
    async read(s) {
      if (mode === 0) {
        reached.resolve();
        await resume.promise;
      }
      return ctx.port.read(s);
    },
    async save(capture) {
      if (mode === 1) {
        reached.resolve();
        await resume.promise;
        throw Error("Interrupted");
      }
      return ctx.port.save(capture);
    },
  };
  const host = await listen({ ...ctx, port, track });
  try {
    const c = await connect(
      host.url,
      state.token,
      scope.projectId,
      undefined,
      ctx.tls.ca,
    );
    if (mode === 0) {
      await reached.promise;
      c.ws.terminate();
      await closed(c);
      resume.resolve();
    } else {
      await c.next("joined");
      if (mode === 1 || mode === 2 || mode === 3) {
        c.edit(0, 0, "# lifecycle " + index + "\n");
        await c.next("accepted");
        if (mode !== 3) {
          c.flush();
          if (mode === 1) {
            await reached.promise;
            c.ws.terminate();
            await closed(c);
            resume.resolve();
          } else await c.next("saved");
        }
      } else if (mode === 4 || mode === 5) {
        c.edit(c.source.indexOf("x-apiora-"), 1, "y");
        await c.next("refused");
        assert(c.draft !== c.source && c.alternatives.length === 1);
      } else c.ws.terminate();
    }
    const [recovery] = await host.stop();
    if (mode === 1) assert(recovery.candidate?.content === c.draft);
    if (mode === 2) assert(recovery.receipt?.head.content === c.draft);
    if (mode === 3) assert(recovery.source === c.draft);
    await tick();
    for (const [key, value] of Object.entries(host.usage()))
      assert.equal(value, 0, key);
  } finally {
    resume.resolve();
    await host.stop();
    destroy();
  }
}
async function lifecycle(ctx) {
  assert(global.gc, "Run with --expose-gc");
  const refs = [];
  const counts = {};
  const track = (owner, type) => {
    counts[type] = (counts[type] ?? 0) + 1;
    refs.push(new WeakRef(owner));
  };
  for (let batch = 0; batch < 5; batch++) {
    global.gc();
    const before = memory();
    for (let i = 0; i < 20; i++) await cycle(ctx, batch * 20 + i, track);
    for (let i = 0; i < 3; i++) {
      await tick();
      global.gc();
    }
    const retained = refs.filter((ref) => ref.deref()).length;
    console.log(
      "Lifecycle",
      JSON.stringify({
        batch,
        before,
        after: memory(),
        tracked: refs.length,
        counts,
        retained,
      }),
    );
    assert.equal(retained, 0);
  }
}

// Timers are local to a throwaway owner. Nothing changes on the shared prototype.
async function measureShape(ctx, scope, metadata) {
  const { isOpenApiStudioContentTooLarge } = createRequire(
    new URL("../packages/studio-spec/package.json", import.meta.url),
  )("@apiora/contracts");
  const registry = new ctx.RevisionCoordinator(ctx.port);
  const room = await registry.open(scope);
  const startMemory = memory();
  const rows = [];
  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  try {
    for (let index = 0; index < 5; index++) {
      await tick();
      const base = room.observe(),
        peer = room.fork();
      try {
        const offset = base.source.indexOf("title: ") + 7;
        const start = performance.now();
        peer.edit(offset, 0, "Q");
        const proposed = peer.source;
        const changed = performance.now();
        assert(!isOpenApiStudioContentTooLarge(proposed));
        const admitted = performance.now();
        assert(peer.projection);
        const projected = performance.now();
        let mutation = 0;
        const receive = room.document.receive;
        room.document.receive = function (update) {
          const time = performance.now();
          try {
            return receive.call(this, update);
          } finally {
            mutation += performance.now() - time;
          }
        };
        const validating = performance.now();
        try {
          assert.equal(room.acceptSplice(base, peer), "accepted");
        } finally {
          delete room.document.receive;
        }
        const accepted = performance.now();
        assert(room.observe().source === proposed);
        const before = performance.now();
        assert(room.document.projection);
        const cached = performance.now();
        assert.equal(room.document.projection.source, proposed);
        rows.push({
          splice: changed - start,
          admission: admitted - changed,
          projection: projected - admitted,
          validation: accepted - validating - mutation,
          mutation,
          postProjection: cached - before,
        });
        memory();
      } finally {
        peer.destroy();
      }
    }
    const began = performance.now();
    const save = room.flush();
    const capture = performance.now() - began;
    await save;
    assert(room.state.receipt?.head.content === room.observe().source);
    console.log(
      "Shape",
      JSON.stringify({
        metadata,
        units: room.observe().source.length,
        rows,
        capture,
        loop: histogram.max / 1e6,
        startMemory,
        after: memory(),
      }),
    );
  } finally {
    histogram.disable();
    await registry.close(scope);
  }
}

async function capacity(ctx, projects) {
  const { tokens } = ctx;
  for (const count of [1, 2, 4, 6]) {
    const samples = [];
    const host = await listen({ ...ctx, metrics: (m) => samples.push(m) });
    try {
      const active = projects.slice(0, count);
      const open = async (s) => {
        const c = await connect(
          host.url,
          tokens.get(s.workspaceId),
          s.projectId,
          undefined,
          ctx.tls.ca,
        );
        await c.next("joined");
        return c;
      };
      const before = memory();
      const pairs = await Promise.all(
        active.map((s) => Promise.all([open(s), open(s)])),
      );
      const initialized = memory();
      const start = performance.now();
      for (let i = 0; i < 5; i++) {
        await Promise.all(
          pairs.map(async ([a, b]) => {
            const source = a.source;
            a.edit(source.indexOf("title: ") + 7, 0, "X");
            // The previous edit may have auto-saved between rounds on slower hosts.
            const previous = a.current;
            const [sender, peer] = await Promise.all([a.next(), b.next()]);
            if (sender.type === "saved") {
              assert.deepEqual(peer, sender);
              assert.equal(sender.epoch, previous.epoch);
              assert.equal(sender.seq, previous.seq);
              assert.equal(
                Number(sender.revision),
                Number(previous.revision) + 1,
              );
              await Promise.all([a.next("accepted"), b.next("update")]);
            } else {
              assert.equal(sender.type, "accepted");
              assert.equal(peer.type, "update");
            }
            assert(
              a.source === b.source &&
                a.source === source.replace("title: ", "title: X"),
            );
          }),
        );
        memory();
      }
      const elapsed = performance.now() - start;
      if (count === 6) {
        const extra = projects.at(-1);
        const c = await connect(
          host.url,
          tokens.get(extra.workspaceId),
          extra.projectId,
          undefined,
          ctx.tls.ca,
        );
        const [code] = await once(c.ws, "close", {
          signal: AbortSignal.timeout(5000),
        });
        assert.equal(code, 1013);
        assert.equal(host.usage().rooms, 6);
      }
      const snapshots = pairs.map(([a]) => a.source);
      for (const [a, b] of pairs) {
        a.ws.terminate();
        b.ws.terminate();
      }
      const again = await Promise.all(active.map(open));
      for (const [i, c] of again.entries()) assert(c.source === snapshots[i]);
      const values = (key) =>
        samples
          .map((m) => m[key])
          .filter(Number.isFinite)
          .sort((a, b) => a - b);
      const timing = {};
      for (const key of [
        "decode",
        "stage",
        "reconcile",
        "encode",
        "broadcast",
      ]) {
        const v = values(key);
        assert(v.length >= count * 5);
        timing[key] = [v[Math.floor(v.length / 2)], v.at(-1)];
      }
      console.log(
        "Capacity",
        JSON.stringify({
          count,
          elapsed,
          before,
          initialized,
          after: memory(),
          usage: host.usage(),
          timing,
        }),
      );
    } finally {
      await host.stop();
      destroy();
    }
  }
}

async function contributorExpiry(ctx, scope) {
  const { workspaceId, projectId } = scope;
  const token = ctx.tokens.get(workspaceId);
  const { sub, role } = ctx.verify(token);
  const base = await ctx.read(scope);
  await ctx.published(scope, base.revision);
  const counts = async () =>
    (
      await ctx.db.query(
        "select (select count(*)::int from project_spec_revisions where project_id=$1) revisions,count(*)::int jobs,sum(attempt_count)::int attempts from lint_jobs where project_id=$1",
        [projectId],
      )
    ).rows[0];
  const before = await counts();
  const requests = ctx.requests.length;
  let deadline;
  const host = await listen({
    ...ctx,
    port: {
      ...ctx.port,
      async authorize(s) {
        await ctx.port.authorize(s);
        // Hold the peer's flush at the authorization boundary until the real JWT expires.
        if (deadline) await delay(Math.max(0, deadline - Date.now() + 10));
      },
    },
  });
  const open = (jwt, previous) =>
    connect(host.url, jwt, projectId, previous, ctx.tls.ca);
  try {
    const b = await open(token);
    await b.next("joined");
    const short = ctx.jwt.sign({ sub, role }, { expiresIn: 4 });
    const a = await open(short);
    await a.next("joined");
    const addition = "# accepted 🚀  \r\n";
    a.edit(base.content.length, 0, addition);
    await Promise.all([a.next("accepted"), b.next("update")]);
    deadline = ctx.verify(short).exp * 1000;
    b.flush();
    await b.next("expired");
    deadline = undefined;
    assert.equal(host.usage().rooms, 0);
    assert.equal(b.draft, base.content + addition);
    assert.deepEqual(await counts(), before);
    assert.equal(ctx.requests.length, requests);
    const external = await ctx.rest(scope, base, base.content + "# REST\n");
    await ctx.published(scope, external.revision);
    const fresh = await open(token, b);
    await fresh.next("reset");
    assert.notEqual(fresh.current.epoch, b.current.epoch);
    assert.equal(fresh.source, external.content);
    assert.equal(fresh.draft, base.content + addition);
    const intent = fresh.edit(external.content.length, 0, addition);
    await fresh.next("accepted");
    fresh.flush();
    const saved = await fresh.next("saved");
    await ctx.published(scope, saved.revision);
    assert.equal((await ctx.read(scope)).content, external.content + addition);
    fresh.send(intent);
    await fresh.next("refused");
    await ctx.workspaces.updateStatus(workspaceId, "archived");
    await closed(await open(token, a));
    assert.equal(ctx.requests.length, requests + 1);
    assert.deepEqual(await counts(), {
      revisions: before.revisions + 2,
      jobs: before.jobs + 2,
      attempts: before.attempts + 2,
    });
    console.log(
      "Expired contributor, REST reconciliation and revocation passed",
    );
  } finally {
    await host.stop();
    destroy();
  }
}

export async function qualify(options) {
  const ctx = { ...options, tls: certificates() };
  const { state, scope, workspaces, api, backend, tokens, create } = ctx;
  const password = randomUUID(),
    email = randomUUID() + "@example.test";
  const tenant = await workspaces.create({
    name: randomUUID(),
    slug: randomUUID(),
    email,
    status: "active",
    passwordHash: await backend("bcrypt").hash(password, 10),
  });
  const login = await api(scope, "/auth/login", "POST", { email, password });
  tokens.set(tenant.id, login.token);
  const second = await create(tenant.id);
  await recovery(ctx, second);
  await lifecycle(ctx);
  const projects = [scope, second];
  for (let i = 0; i < 5; i++) {
    const owner = i % 2 ? tenant.id : state.workspaceId;
    const title = randomUUID();
    const source =
      i < 2
        ? fixture(title, i === 1)
        : "openapi: 3.1.0\ninfo: {title: " +
          title +
          ", version: 1.0.0}\npaths: {}\n";
    projects.push(await create(owner, source));
  }
  await capacity(ctx, projects);
  await measureShape(ctx, projects[2], false);
  await measureShape(ctx, projects[3], true);
  await contributorExpiry(ctx, projects[5]);
}
