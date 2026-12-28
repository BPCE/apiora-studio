import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createRequire } from "node:module";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { setTimeout as delay } from "node:timers/promises";
import WebSocket from "ws";
import { intentKey, listen, origin } from "./collaboration-transport.mjs";

const Y = createRequire(
  new URL("../packages/studio-spec/package.json", import.meta.url),
)("yjs");
const deadline = () => ({ signal: AbortSignal.timeout(10000) });
const clients = new Set();
async function connect(url, jwt, project, previous, ca) {
  const began = performance.now();
  const ws = new WebSocket(url, { origin, ca, perMessageDeflate: false });
  const queue = [];
  let wake;
  const doc = new Y.Doc();
  const observations = new WeakMap();
  const client = {
    ws,
    doc,
    send: (m) => ws.send(JSON.stringify({ v: 1, ...m })),
    draft: previous?.draft,
    base: previous?.base,
    intentions: [...(previous?.intentions ?? [])],
    accepted: new Set(previous?.accepted),
    durable: previous?.durable,
    capture: previous?.capture,
    alternatives: [...(previous?.alternatives ?? [])],
    get pending() {
      return this.intentions[0];
    },
  };
  clients.add(client);
  ws.on("message", (raw) => {
    queue.push(JSON.parse(raw));
    wake?.();
  });
  ws.on("close", () => wake?.());
  client.next = async (type) => {
    if (!queue.length && ws.readyState === 1)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("Timeout " + type)), 10000);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    const m = queue.shift();
    assert(m);
    if (type) assert.equal(m.type, type);
    if (m.type === "expired" && m.epoch === client.current?.epoch) {
      client.draft ??= client.source;
      if (m.request || m.receiptRequest)
        client.capture = {
          epoch: m.epoch,
          id: m.request ?? m.receiptRequest,
          status: "expired",
          receipt: m.receipt,
          receiptRequest: m.receiptRequest,
        };
    }
    if (m.type === "saved" || m.type === "uncertain") {
      if (m.request)
        client.capture = {
          epoch: m.epoch,
          id: m.request,
          receipt: m.receipt,
          status: m.type,
        };
      if (m.type === "saved")
        client.durable = { revision: m.revision, etag: m.etag };
    }
    if (m.type === "reset") client.draft ??= previous?.source;
    if (m.update) {
      if (m.incremental && !client.current)
        Y.applyUpdate(doc, Y.encodeStateAsUpdate(previous.doc));
      Y.applyUpdate(doc, Buffer.from(m.update, "base64"));
      assert.equal(
        Buffer.from(Y.encodeStateVector(doc)).toString("base64"),
        m.vector,
      );
      client.durable = { revision: m.revision, etag: m.etag };
      client.current = m;
      client.source = doc.getText("yaml").toString();
      observations.set(m, client.source);
      if (
        client.pending &&
        m.id === client.pending.id &&
        (m.type === "accepted" || m.type === "joined")
      ) {
        client.accepted.add(m.id);
        client.intentions.shift();
      }
    }
    if (
      m.type === "expired" ||
      m.type === "reset" ||
      m.type === "refused" ||
      (m.type === "joined" && client.pending)
    ) {
      const source = m.type === "reset" ? previous.source : client.source;
      if (
        client.draft !== undefined &&
        !client.alternatives.some(
          (x) =>
            x.draft === client.draft &&
            x.source === source &&
            x.base === client.base,
        )
      ) {
        assert(
          client.alternatives.length < 4,
          "Export retained alternatives before resuming",
        );
        client.alternatives.push({
          base: client.base,
          draft: client.draft,
          source,
          durable: previous?.durable ?? client.durable,
          capture: client.capture,
          pending: [...client.intentions],
        });
      }
    }
    if (m.type === "joined" || m.type === "reset") previous = undefined;
    return m;
  };
  client.edit = (offset, count, insert, base = client.current) => {
    const { epoch, token } = base;
    const predecessor = client.intentions.at(-1);
    const source = predecessor ? client.draft : observations.get(base);
    assert.equal(typeof source, "string");
    assert(
      client.intentions.length < 16 &&
        insert.length <= 16384 &&
        client.accepted.size < 512,
    );
    assert(
      Number.isSafeInteger(offset) &&
        Number.isSafeInteger(count) &&
        offset >= 0 &&
        count >= 0 &&
        offset + count <= source.length,
    );
    if (!predecessor)
      client.base = {
        epoch,
        seq: base.seq,
        revision: client.durable.revision,
        source,
      };
    client.draft =
      source.slice(0, offset) + insert + source.slice(offset + count);
    const intent = Object.freeze({
      type: "edit",
      id: randomUUID(),
      epoch,
      token,
      offset,
      count,
      insert,
      ...(predecessor ? { dependsOn: predecessor.id } : {}),
    });
    client.intentions.push(intent);
    // Dependent edits are local alternatives. Never rebind them to a new observation.
    if (!predecessor) client.send(intent);
    return intent;
  };
  client.flush = () =>
    client.send({ type: "flush", epoch: client.current.epoch });
  await once(ws, "open", deadline());
  client.send({ type: "auth", jwt });
  if (!project) return client;
  await client.next("authenticated");
  client.authMs = performance.now() - began;
  const { epoch = "", seq = -1, vector = "" } = previous?.current ?? {};
  client.send({
    type: "join",
    project,
    epoch,
    seq,
    vector,
    pending: client.pending ? intentKey(client.pending) : null,
  });
  return client;
}
async function reconnect(url, token, id, previous) {
  for (let n = 0; n < 3; n++) {
    try {
      return await connect(url, token, id, previous);
    } catch (error) {
      if (n === 2 || error.code !== "ECONNREFUSED") throw error;
      await delay(50 * 2 ** n + Math.random() * 25);
    }
  }
}
async function closed(c) {
  if (c.ws.readyState !== 3) await once(c.ws, "close", deadline());
}
function destroy() {
  for (const c of clients) {
    c.ws.terminate();
    c.doc.destroy();
  }
  clients.clear();
}
async function processLoss(scope, state, read) {
  let previous;
  let committed;
  for (let stage = 0; stage < 3; stage++) {
    const child = fork(
      new URL("./revision-coordination-live.mjs", import.meta.url),
      [state.directory + "/state.json", "transport-host", scope.projectId],
      { stdio: ["ignore", "ignore", "inherit", "ipc"] },
    );
    const exit = once(child, "exit");
    try {
      const [url] = await once(child, "message", deadline());
      const c = await reconnect(url, state.token, scope.projectId, previous);
      await c.next(stage ? "reset" : "joined");
      if (previous) {
        assert(c.current.epoch !== previous.current.epoch);
        assert(
          c.source === committed.content && c.current.etag === committed.etag,
        );
        assert(c.draft === previous.draft);
      }
      if (stage === 2) {
        assert(c.draft === committed.content + "# volatile\n");
        break;
      }
      c.edit(c.source.length, 0, stage ? "# volatile\n" : "# durable\n");
      await c.next("accepted");
      if (!stage) {
        c.flush();
        await c.next("saved");
        committed = await read(scope);
        assert(c.source === committed.content);
      }
      previous = c;
    } finally {
      child.kill("SIGKILL");
      const [, signal] = await exit;
      assert.equal(signal, "SIGKILL");
    }
  }
  console.log("Committed and volatile process loss passed");
}

export async function qualify(options) {
  const {
    state,
    scope,
    read,
    rest,
    create,
    published,
    requests,
    loseNext,
    jwt,
    verify,
    db,
    port,
  } = options;
  const { token, workspaceId } = state;
  const id = scope.projectId;
  const metrics = [];
  const start = () => listen({ ...options, metrics: (m) => metrics.push(m) });
  let host = await start();
  const open = async (project = id, previous, type = "joined") => {
    const c = await reconnect(host.url, token, project, previous);
    await c.next(type);
    return c;
  };
  try {
    for (const [url, from] of [
      [host.url, "http://localhost:4200"],
      [host.url + "?x=1", origin],
    ]) {
      const ws = new WebSocket(url, { origin: from });
      await assert.rejects(once(ws, "open", deadline()), {
        code: "ECONNRESET",
      });
    }
    const { sub, role } = verify(token);
    for (const invalid of [
      "",
      "invalid",
      jwt.sign({ sub, role }, { expiresIn: -1 }),
    ])
      await closed(await connect(host.url, invalid));
    await closed(await connect(host.url, token, randomUUID()));
    const head = await read(scope);
    await published(scope, head.revision);
    const [a, b, c] = await Promise.all([open(), open(), open()]);
    for (const p of [a, b, c])
      assert(p.source === head.content && p.current.epoch === a.current.epoch);
    const base = b.current;
    a.edit(a.source.indexOf("title: ") + 7, 0, "Billing");
    await Promise.all([a.next("accepted"), b.next("update"), c.next("update")]);
    b.edit(head.content.indexOf("version: ") + 9, 1, "2", base);
    await Promise.all([a.next("update"), b.next("accepted"), c.next("update")]);
    const expected = head.content
      .replace("title: ", "title: Billing")
      .replace("version: 1", "version: 2");
    for (const p of [a, b, c]) assert(p.source === expected);
    loseNext();
    a.flush();
    await Promise.all([a, b, c].map((p) => p.next("uncertain")));
    b.flush();
    await Promise.all([a, b, c].map((p) => p.next("saved")));
    assert.equal(requests.length, 2);
    assert.equal(requests[0].saveRequestId, requests[1].saveRequestId);
    const saved = await read(scope);
    assert(saved.content === expected);
    await published(scope, saved.revision);
    const counts = (
      await db.query(
        "select count(*)::int as n from lint_jobs where project_id=$1",
        [id],
      )
    ).rows[0];
    assert.equal(counts.n, 2);
    const lost = a.edit(0, 0, "# received\n");
    await Promise.all([b.next("update"), c.next("update")]);
    a.ws.terminate();
    await closed(a);
    const reconnectStart = performance.now();
    const rejoined = await open(id, a);
    console.log("Incremental reconnect ms", performance.now() - reconnectStart);
    assert(
      rejoined.current.incremental &&
        rejoined.current.id === lost.id &&
        !rejoined.pending,
    );
    assert(rejoined.source === "# received\n" + expected);
    const stale = c.current;
    const at = rejoined.source.indexOf("Billing");
    rejoined.edit(at, 7, "Catalog");
    await Promise.all([
      rejoined.next("accepted"),
      b.next("update"),
      c.next("update"),
    ]);
    c.edit(at, 7, "Catalog", stale);
    await c.next("refused");
    await closed(c);
    assert(!rejoined.source.includes("CatalogCatalog"));
    const fresh = await open(id, c);
    assert(fresh.source === rejoined.source && fresh.draft === c.draft);
    fresh.send(c.pending);
    await fresh.next("refused");
    const privateOffset = b.source.indexOf("custom");
    b.edit(privateOffset, 6, "change");
    await b.next("refused");
    const remote = await rest(scope, saved, saved.content + "# independent\n");
    rejoined.flush();
    await rejoined.next("invalidated");
    assert((await read(scope)).etag === remote.etag);
    const replacement = await open(id, rejoined, "reset");
    assert(
      replacement.source === remote.content &&
        replacement.draft === rejoined.draft,
    );
    replacement.ws.send(Buffer.from([0]));
    await closed(replacement);
    console.log(
      "Auth, disjoint edits, conflict, private source, replay, REST and epoch recovery passed",
    );
    await host.stop();
    destroy();
    host = await start();
    const prefix =
      "openapi: 3.1.0\ninfo:\n  title: " +
      randomUUID() +
      "\n  version: 1.0.0\npaths: {}\n";
    const source = prefix + "# x\n".repeat(19993) + "# end\n# ";
    const full = source.padEnd(499999, "a");
    const large = await create(workspaceId, full);
    const left = await open(large.projectId),
      right = await open(large.projectId);
    assert(left.source === full);
    const common = right.current;
    left.edit(full.length, 0, "z");
    await Promise.all([left.next("accepted"), right.next("update")]);
    right.edit(full.indexOf("# x") + 2, 0, "b", common);
    assert.equal((await right.next("refused")).reason, "oversized");
    assert(
      right.base.source === full && right.draft === full.replace("# x", "# bx"),
    );
    left.edit(full.length - 1, 1, "\n");
    assert.equal((await left.next("refused")).reason, "oversized");
    const [dirty] = await host.stop();
    assert(dirty.source === full + "z");
    host = await start();
    const restored = await open(large.projectId, left, "reset");
    assert(restored.source === full && restored.draft === left.draft);
    restored.send(left.pending);
    await closed(restored);
    const small = await create(
      workspaceId,
      prefix.replace("title: ", "title: Hello"),
    );
    const writer = await open(small.projectId);
    writer.edit(writer.source.length, 0, "oops: [");
    await writer.next("accepted");
    writer.flush();
    await writer.next("volatile");
    const before = requests.length;
    writer.edit(writer.source.length, 0, "]");
    await writer.next("accepted");
    const originalRead = port.read;
    port.read = async () => {
      throw Error("Read unavailable");
    };
    writer.flush();
    const pending = await writer.next("uncertain");
    assert(pending.receipt);
    port.read = originalRead;
    writer.flush();
    const verified = await writer.next("saved");
    assert.equal(verified.revision, pending.receipt);
    assert.equal(requests.length, before + 1);
    writer.edit(writer.source.length, 0, "\n# historical");
    await writer.next("accepted");
    loseNext();
    writer.flush();
    await writer.next("uncertain");
    const historical = await read(small);
    const external = await rest(
      small,
      historical,
      historical.content + "\n# rest",
    );
    writer.flush();
    assert.equal(
      (await writer.next("invalidated")).receipt,
      historical.revision,
    );
    assert((await read(small)).etag === external.etag);
    const concurrent = await Promise.all([
      open(small.projectId),
      open(small.projectId),
    ]);
    const [first, second] = concurrent;
    const original = first.source;
    first.edit(original.indexOf("title: ") + 7, 0, "X");
    second.edit(original.indexOf("version: ") + 9, 0, "Y");
    // Delivery order is free, but both replies and the exact merged text are mandatory.
    await Promise.all(
      concurrent.map(async (participant) => {
        const messages = [await participant.next(), await participant.next()];
        assert.deepEqual(messages.map((m) => m.type).sort(), [
          "accepted",
          "update",
        ]);
        assert(
          participant.source ===
            original
              .replace("title: ", "title: X")
              .replace("version: ", "version: Y"),
        );
      }),
    );
    const same = second.current;
    const title = first.source.indexOf("XHello");
    first.edit(title, 6, "Billing");
    await Promise.all([first.next("accepted"), second.next("update")]);
    second.edit(title, 6, "Billing", same);
    assert.equal((await second.next("refused")).reason, "conflict");
    assert(
      first.source.includes("title: Billing") &&
        !first.source.includes("BillingBilling"),
    );
    first.ws.terminate();
    const { workspaces, api, backend, tokens } = options;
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
    const separate = await create(tenant.id);
    await closed(await connect(host.url, token, separate.projectId));
    await closed(await connect(host.url, login.token, id));
    const other = await connect(host.url, login.token, separate.projectId);
    await other.next("joined");
    other.edit(0, 0, "# archived\n");
    await other.next("accepted");
    const writes = requests.length;
    await workspaces.updateStatus(tenant.id, "archived");
    other.flush();
    await closed(other);
    await closed(await connect(host.url, login.token, separate.projectId));
    assert.equal(requests.length, writes);
    const removed = await open(small.projectId);
    await api(small, "/projects/" + small.projectId, "DELETE");
    removed.flush();
    await closed(removed);
    await closed(await connect(host.url, token, small.projectId));
    console.log(
      "Admission, dirty shutdown, invalid YAML, verification, historical receipt and access loss passed",
    );
    await host.stop();
    destroy();
    for (const lines of [1000, 3000, 10000, 20000]) {
      const version =
        lines === 1000
          ? "swagger: '2.0'"
          : lines === 3000
            ? "openapi: 3.0.3"
            : "openapi: 3.1.0";
      const prefix =
        version +
        "\ninfo:\n  title: " +
        randomUUID() +
        "\n  version: 1.0.0\npaths: {}\n";
      const source = prefix + "# abcdefghi\n".repeat(lines - 6) + "# end";
      const s = await create(workspaceId, source);
      const registry = new options.RevisionCoordinator(port);
      const measured = await registry.open(s);
      const projections = [];
      for (let index = 0; index < 10; index++) {
        const replica = measured.fork();
        try {
          replica.edit(source.length, 0, "x");
          const start = performance.now();
          assert(replica.projection);
          projections.push(performance.now() - start);
        } finally {
          replica.destroy();
        }
      }
      await registry.close(s);
      projections.sort((a, b) => a - b);
      for (const size of [1, 2, 4]) {
        host = await start();
        const started = performance.now();
        const group = await Promise.all(
          Array.from({ length: size }, () => open(s.projectId)),
        );
        const init = performance.now() - started;
        const initialBytes = Buffer.byteLength(
          group[0].current.update,
          "base64",
        );
        const editStart = performance.now();
        assert(group[0].source === source);
        metrics.length = 0;
        for (let i = 0; i < 10; i++) {
          group[0].edit(group[0].source.length, 0, "x");
          await Promise.all(
            group.map((p, j) => p.next(j ? "update" : "accepted")),
          );
          assert(group.every((p) => p.source === source + "x".repeat(i + 1)));
        }
        const throughput = 10000 / (performance.now() - editStart);
        const samples = (key) =>
          metrics
            .map((m) => m[key])
            .filter(Number.isFinite)
            .sort((a, b) => a - b);
        const summary = (key) =>
          [samples(key)[4], samples(key)[9]].map((v) => v.toFixed(3));
        console.log(
          JSON.stringify({
            lines,
            size,
            init,
            initialBytes,
            auth: group.map((p) => p.authMs),
            projection: [projections[4], projections[9]],
            queue: Math.max(...samples("queue")),
            throughput,
            decode: summary("decode"),
            admission: summary("admission"),
            broadcast: summary("broadcast"),
            rss: process.memoryUsage().rss,
            bytes: Y.encodeStateAsUpdate(group[0].doc).length,
          }),
        );
        const [recovery] = await host.stop();
        assert(recovery.source === group[0].source);
        destroy();
      }
    }
    host = await start();
    await processLoss(scope, state, read);
    const pressure = await create(
      workspaceId,
      prefix.replace("title: ", "title: Stress"),
    );
    const rapid = await open(pressure.projectId);
    // One reply per request isolates rate limiting from pipelining.
    for (let i = 0; i < 30; i++) {
      rapid.flush();
      await rapid.next("saved");
    }
    rapid.flush();
    await closed(rapid);
    const [active, slow] = await Promise.all([
      open(pressure.projectId),
      open(pressure.projectId),
    ]);
    const baseline = active.source;
    const histogram = monitorEventLoopDelay({ resolution: 10 });
    histogram.enable();
    slow.ws.pause();
    const pressureStart = performance.now();
    const invalid = "broken: [\n# ";
    const length = 16000;
    let lastSize = 0;
    for (let i = 0; i < 160; i++) {
      const fragment = invalid + (i % 2 ? "東" : "界").repeat(length);
      active.edit(baseline.length, lastSize, fragment);
      lastSize = fragment.length;
      let reply = await active.next();
      if (reply.type === "volatile") reply = await active.next();
      assert.equal(reply.type, "accepted");
      assert(active.source === baseline + fragment);
      await delay(38);
    }
    histogram.disable();
    slow.ws.resume();
    await closed(slow);
    assert.equal(active.ws.readyState, WebSocket.OPEN);
    const bytes = Y.encodeStateAsUpdate(active.doc).length;
    console.log(
      "Pressure passed",
      JSON.stringify({
        elapsed: performance.now() - pressureStart,
        bytes,
        units: active.source.length,
        loopP95: histogram.percentile(95) / 1e6,
        rss: process.memoryUsage().rss,
      }),
    );
  } finally {
    destroy();
    await host.stop();
  }
}

export { connect, closed, destroy };
