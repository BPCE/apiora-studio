// Disposable review host only. No application imports this module.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { WebSocketServer } from "ws";

export const origin = "http://127.0.0.1:4200";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const encode = (bytes) => Buffer.from(bytes).toString("base64");
const limit = 65536;
const maxOutgoing = 12 * 1024 * 1024;
const maxWork = 24;
const maxRooms = 6;

// Only flat envelopes are valid. Bound nesting and key count before JSON allocation.
function decode(bytes) {
  let quoted = false,
    fields = 1;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (quoted && b === 92) {
      i++;
      continue;
    }
    if (b === 34) quoted = !quoted;
    else if (!quoted) {
      if (b === 44) check(++fields <= 12);
      if (b === 91 || (b === 123 && i !== 0)) throw Error("Nested envelope");
    }
  }
  const value = JSON.parse(bytes.toString());
  check(
    value && typeof value === "object" && Object.keys(value).length === fields,
  );
  return value;
}
// Bind lost acknowledgements to the original splice, including its observation.
// The digest is an idempotency key, never an authorization credential.
export function intentKey({ id, epoch, token, offset, count, insert }) {
  return (
    id +
    "." +
    createHash("sha256")
      .update(JSON.stringify([epoch, token, offset, count, insert]))
      .digest("hex")
  );
}
function check(condition) {
  if (!condition) throw Error("Protocol refused");
}
function fields(message, names) {
  check(
    message.v === 1 &&
      Object.keys(message).length === names.length + 2 &&
      ["v", "type", ...names].every((name) => Object.hasOwn(message, name)),
  );
}

export async function listen({
  state,
  verify,
  port,
  RevisionCoordinator,
  metrics = () => {},
  tls,
  track = () => {},
}) {
  assert.equal(process.env.NODE_ENV, "test");
  assert.match(state.dbName, /^modeling_review_[a-f0-9]{32}$/);
  assert.equal(state.bucket, state.dbName.replaceAll("_", "-"));
  assert.equal(state.api, "http://127.0.0.1:3107");
  const registry = new RevisionCoordinator({
    uuid: () => port.uuid(),
    sha256: (value) => port.sha256(value),
    authorize: (scope) => port.authorize(scope),
    read: (scope) => port.read(scope),
    async save(capture) {
      const current = rooms.get(capture.workspaceId + "/" + capture.projectId);
      check(current?.epoch === capture.epoch && current.deadline > Date.now());
      return port.save(capture);
    },
  });
  const rooms = new Map(),
    sockets = new Set();
  const connections = new Set(),
    active = new Set();
  let pending = 0,
    outgoing = 0,
    closing = false;
  const reject = (_, res) => res.writeHead(404).end();
  const server = tls
    ? createSecureServer(
        {
          key: tls.key,
          cert: tls.cert,
          maxHeaderSize: 4096,
          handshakeTimeout: 3000,
        },
        reject,
      )
    : createServer({ maxHeaderSize: 4096 }, reject);
  function usage() {
    const owners = [...rooms.values()];
    const sum = (f) => owners.reduce((n, e) => n + f(e), 0);
    return {
      connections: connections.size,
      sockets: sockets.size,
      rooms: rooms.size,
      participants: sum((e) => e.clients.size),
      pending,
      active: active.size,
      outgoing,
      observations: sum((e) => e.history.length),
      accepted: sum((e) => e.acceptedIds.size),
      encoded: sum((e) => e.history.reduce((n, h) => n + h.bytes, 0)),
      reservedIngress: limit * sockets.size,
      // Fixed slots reserve head, observations, projections, capture and receipt sources.
      reservedSourceUnits: owners.length * 500000 * 10,
      reservedRecoverySlots: owners.length * 2,
      reservedReplicaSlots: owners.length * 5,
      reservedHistorySlots: owners.length * 2,
      reservedQueueBytes: active.size * limit,
      saveTimers: sum((e) => Number(!!e.timer)),
      listeners: [...sockets].reduce(
        (n, ws) => n + ws.listenerCount("message"),
        0,
      ),
    };
  }
  server.maxConnections = 32;
  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false,
    maxPayload: limit,
    maxFragments: 16,
    maxBufferedChunks: 64,
  });
  server.on("connection", (socket) => {
    connections.add(socket);
    socket.once("close", () => connections.delete(socket));
  });
  server.on(tls ? "secureConnection" : "connection", (socket) => {
    const timeout = setTimeout(() => socket.destroy(), 3000);
    socket.once("close", () => clearTimeout(timeout));
    socket.once("upgrade-ok", () => clearTimeout(timeout));
  });
  let windowStart = Date.now(),
    attempts = 0;
  server.on("upgrade", (req, socket, head) => {
    if (Date.now() - windowStart > 1000) {
      windowStart = Date.now();
      attempts = 0;
    }
    if (
      req.url !== "/review/v1" ||
      req.headers.origin !== origin ||
      req.headers.authorization ||
      req.headers.cookie
    )
      return socket.destroy();
    if (closing || ++attempts > 48 || sockets.size >= 24)
      return socket.end(
        "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
      );
    wss.handleUpgrade(req, socket, head, (ws) => {
      socket.emit("upgrade-ok");
      connect(ws, socket);
    });
  });
  // Bound both the number of owners and the work waiting behind each owner.
  function enqueue(entry, work) {
    if (closing || entry.pending >= 12 || pending >= maxWork)
      return Promise.reject(Error("Queue full"));
    pending++;
    entry.pending++;
    const next = entry.tail.then(work).finally(() => {
      entry.pending--;
      pending--;
    });
    entry.tail = next.catch(() => {});
    return next;
  }
  function retain(entry) {
    const replica = entry.room.fork();
    track(replica.doc, "document");
    track(replica.history, "undo");
    const vector = encode(replica.vector());
    const previous = entry.history[0];
    const delta = replica.encode(previous?.replica.vector()).bytes;
    entry.history.unshift({
      replica,
      bytes: replica.encode().bytes.length,
      vector,
      delta: encode(delta),
      base: entry.room.observe(),
      seq: entry.seq,
    });
    if (entry.history.length > 2) entry.history.pop().replica.destroy();
  }
  function discard(entry) {
    clearTimeout(entry.timer);
    for (const item of entry.history) item.replica.destroy();
    rooms.delete(entry.key);
    return registry.close(entry.scope);
  }
  async function deliver(client, payload) {
    await port.authorize(client.entry.scope);
    check(client.valid() && client.ws.readyState === 1);
    const data = JSON.stringify({ v: 1, ...payload });
    check(Buffer.byteLength(data) + client.ws.bufferedAmount <= 3000000);
    const size = Buffer.byteLength(data);
    check(outgoing + size <= maxOutgoing);
    outgoing += size;
    client.ws.send(data, () => {
      outgoing -= size;
    });
  }
  async function sync(client, kind, id) {
    const e = client.entry,
      current = e.history[0];
    const prior = e.history[1];
    const token = randomUUID();
    client.observations.set(token, current.seq);
    if (client.observations.size > 2)
      client.observations.delete(client.observations.keys().next().value);
    const incremental =
      prior && client.vector === prior.vector && client.seq === prior.seq;
    const update = incremental
      ? current.delta
      : encode(current.replica.encode().bytes);
    await deliver(client, {
      type: kind,
      id,
      epoch: e.epoch,
      seq: e.seq,
      vector: current.vector,
      token,
      update,
      incremental: !!incremental,
      revision: e.revision,
      etag: e.etag,
    });
    client.vector = current.vector;
    client.seq = e.seq;
  }
  function broadcast(e, send) {
    return Promise.all(
      [...e.clients].map((c) => send(c).catch(() => c.ws.terminate())),
    );
  }
  function expired(e) {
    return e.deadline !== undefined && Date.now() >= e.deadline;
  }

  // Never transfer a contributor's authority to a later session. Detach first
  // so a late callback cannot close a replacement owner for the same scope.
  async function retireExpired(e) {
    if (rooms.get(e.key) !== e) return;
    const { candidate, receipt } = await discard(e);
    await broadcast(e, (c) =>
      deliver(c, {
        type: "expired",
        epoch: e.epoch,
        request: candidate?.saveRequestId,
        receipt: receipt?.head.revision,
        receiptRequest: receipt?.capture.saveRequestId,
      }),
    );
    for (const c of e.clients) c.ws.close();
  }

  async function persist(e) {
    if (rooms.get(e.key) !== e) return;
    clearTimeout(e.timer);
    e.timer = undefined;
    if (expired(e)) return retireExpired(e);
    try {
      await e.room.flush();
      if (expired(e)) return retireExpired(e);
    } catch {
      if (expired(e)) return retireExpired(e);
      const state = e.room.state;
      const terminal = ["obsolete", "access-lost"].includes(state.status);
      await broadcast(e, (c) =>
        deliver(c, {
          type: terminal ? "invalidated" : "uncertain",
          epoch: e.epoch,
          receipt: state.receipt?.head.revision,
          request: state.candidate?.saveRequestId,
        }),
      );
      if (terminal) {
        for (const c of e.clients) c.ws.close();
        await discard(e);
      }
      return;
    }
    const { committed, acknowledged, status } = e.room.state;
    if (status === "clean") e.deadline = undefined;
    e.revision = committed.revision;
    e.etag = committed.etag;
    await broadcast(e, (c) =>
      deliver(c, {
        type: status === "clean" ? "saved" : "volatile",
        epoch: e.epoch,
        seq: acknowledged?.sequence ?? 0,
        revision: e.revision,
        etag: e.etag,
        request: acknowledged?.saveRequestId,
      }),
    );
  }
  async function join(c, m) {
    fields(m, ["project", "epoch", "vector", "seq", "pending"]);
    check(
      typeof m.project === "string" &&
        uuid.test(m.project) &&
        typeof m.vector === "string" &&
        m.vector.length <= 16384 &&
        Number.isSafeInteger(m.seq) &&
        typeof m.epoch === "string",
    );
    check(
      m.pending === null ||
        (typeof m.pending === "string" &&
          m.pending.length === 101 &&
          uuid.test(m.pending.slice(0, 36)) &&
          /^\.[0-9a-f]{64}$/.test(m.pending.slice(36))),
    );
    const scope = { workspaceId: c.subject, projectId: m.project };
    await port.authorize(scope);
    check(c.valid() && !closing);
    const key = scope.workspaceId + "/" + scope.projectId;
    if (!rooms.has(key)) {
      if (rooms.size >= maxRooms || pending >= maxWork)
        return c.ws.close(1013, "Capacity");
      rooms.set(key, {
        scope,
        key,
        history: [],
        acceptedIds: new Map(),
        clients: new Set(),
        tail: Promise.resolve(),
        pending: 0,
        seq: 0,
        last: Date.now(),
      });
    }
    const e = rooms.get(key);
    if (e.clients.size >= 8 || pending >= maxWork)
      return c.ws.close(1013, "Capacity");
    await enqueue(e, async () => {
      if (e.clients.size >= 8) return c.ws.close(1013, "Capacity");
      check(rooms.get(key) === e);
      if (expired(e)) {
        await retireExpired(e);
        return join(c, m);
      }
      try {
        check(c.valid());
        e.room = await registry.open(scope);
      } catch (error) {
        if (
          (!e.room && e.pending === 1) ||
          (e.room && ["access-lost", "obsolete"].includes(e.room.status))
        ) {
          for (const peer of e.clients) peer.ws.terminate();
          await discard(e);
        }
        throw error;
      }
      if (!e.epoch) {
        track(e.room, "room");
        track(e.room.document.doc, "document");
        track(e.room.document.history, "undo");
        const { epoch, committed } = e.room.state;
        Object.assign(e, {
          epoch,
          revision: committed.revision,
          etag: committed.etag,
        });
        retain(e);
      }
      check(c.valid());
      c.entry = e;
      e.clients.add(c);
      if (m.epoch === e.epoch) {
        c.vector = m.vector;
        c.seq = m.seq;
      }
      const requested = m.pending?.slice(0, 36);
      const accepted =
        requested &&
        m.epoch === e.epoch &&
        e.acceptedIds.get(requested) === m.pending;
      await sync(
        c,
        m.epoch && m.epoch !== e.epoch ? "reset" : "joined",
        accepted ? requested : undefined,
      );
    });
  }
  async function message(c, m) {
    if (!c.subject) {
      fields(m, ["jwt"]);
      check(
        m.type === "auth" && typeof m.jwt === "string" && m.jwt.length < 4096,
      );
      const identity = verify(m.jwt);
      check(
        identity.role === "workspace" &&
          uuid.test(identity.sub) &&
          Number.isSafeInteger(identity.exp),
      );
      c.subject = identity.sub;
      c.expires = identity.exp * 1000;
      check(c.valid());
      c.ws.send(JSON.stringify({ v: 1, type: "authenticated" }));
      return;
    }
    if (!c.entry) {
      check(m.type === "join");
      return join(c, m);
    }
    const e = c.entry;
    if (pending >= maxWork || e.pending >= 12)
      return c.ws.close(1013, "Capacity");
    await enqueue(e, async () => {
      check(rooms.get(e.key) === e && m.epoch === e.epoch && c.valid());
      await port.authorize(e.scope);
      check(c.valid());
      if (expired(e)) return retireExpired(e);
      if (m.type === "leave") {
        fields(m, ["epoch"]);
        return c.ws.close();
      }
      if (m.type === "flush") {
        fields(m, ["epoch"]);
        return persist(e);
      }
      fields(m, ["epoch", "token", "id", "offset", "count", "insert"]);
      check(
        m.type === "edit" &&
          typeof m.id === "string" &&
          uuid.test(m.id) &&
          typeof m.insert === "string" &&
          m.insert.length <= 16384,
      );
      if (e.seq >= 512 || e.history[0].bytes > 2000000)
        return c.ws.close(1013, "State capacity");
      const observed = c.observations.get(m.token);
      const item = e.history.find((h) => h.seq === observed);
      const start = performance.now();
      let result = "stale";
      if (item && !e.acceptedIds.has(m.id)) {
        check(typeof m.token === "string" && m.token.length === 36);
        const peer = item.replica.fork();
        try {
          peer.edit(m.offset, m.count, m.insert);
          const staged = performance.now();
          result = e.room.acceptSplice(item.base, peer);
          metrics({
            stage: staged - start,
            reconcile: performance.now() - staged,
          });
        } finally {
          peer.destroy();
        }
      }
      if (result !== "accepted") {
        c.observations.clear();
        await deliver(c, {
          type: "refused",
          reason: result,
          id: m.id,
          epoch: e.epoch,
        });
        return c.ws.close();
      }
      e.acceptedIds.set(m.id, intentKey(m));
      c.observations.clear();
      e.deadline = Math.min(e.deadline ?? Infinity, c.expires);
      e.seq++;
      const encoding = performance.now();
      retain(e);
      metrics({ encode: performance.now() - encoding });
      const admitted = performance.now();
      e.timer ??= setTimeout(() => {
        e.timer = undefined;
        enqueue(e, () => persist(e)).catch(() =>
          broadcast(e, (p) => deliver(p, { type: "volatile", epoch: e.epoch })),
        );
      }, 1500);
      await broadcast(e, (peer) =>
        sync(
          peer,
          peer === c ? "accepted" : "update",
          peer === c ? m.id : undefined,
        ),
      );
      metrics({
        admission: admitted - start,
        broadcast: performance.now() - admitted,
        queue: e.pending,
      });
    });
  }
  function connect(ws, socket) {
    sockets.add(ws);
    track(ws, "socket");
    const c = {
      ws,
      observations: new Map(),
      expires: Date.now() + 2500,
      last: Date.now(),
      valid: () => ws.readyState === 1 && Date.now() < c.expires,
    };
    let busy = false,
      period = Date.now(),
      count = 0;
    let firstChunk;
    // ws 8.23.4 has no public partial-message event. Inspect only at the
    // synchronous data boundary, after its uncompressed receiver has drained.
    function chunk() {
      const receiver = ws._receiver;
      if (!receiver || typeof receiver._state !== "number")
        return ws.terminate();
      if (receiver._fragmented || receiver._bufferedBytes || receiver._state)
        firstChunk ??= Date.now();
      else firstChunk = undefined;
    }

    socket.on("data", chunk);
    ws.once("close", () => socket.off("data", chunk));
    ws.on("error", () => ws.terminate());
    ws.on("close", () => {
      sockets.delete(ws);
      c.entry?.clients.delete(c);
    });
    const sweep = setInterval(() => {
      if (
        !c.valid() ||
        Date.now() - c.last > 30000 ||
        (firstChunk && Date.now() - firstChunk > 3000)
      )
        ws.terminate();
    }, 250);
    ws.once("close", () => clearInterval(sweep));
    ws.on("message", async (data, binary) => {
      try {
        if (Date.now() - period >= 1000) {
          count = 0;
          period = Date.now();
        }
        check(!binary && !busy && c.valid() && ++count <= 32);
        check(firstChunk === undefined || Date.now() - firstChunk <= 3000);
        if (closing || active.size >= maxWork)
          return ws.close(1013, "Capacity");
        firstChunk = undefined;
        busy = true;
        c.last = Date.now();
        const start = performance.now();
        let m;
        try {
          m = decode(data);
        } finally {
          metrics({ decode: performance.now() - start });
        }
        const work = message(c, m);
        active.add(work);
        try {
          await work;
        } finally {
          active.delete(work);
        }
      } catch {
        ws.terminate();
      } finally {
        busy = false;
      }
    });
  }
  const cleanup = setInterval(() => {
    for (const e of rooms.values()) {
      if (!e.pending && expired(e)) void retireExpired(e);
      else if (e.clients.size || e.pending) e.last = Date.now();
      else if (
        !e.room ||
        (Date.now() - e.last > 30000 && e.room.status === "clean")
      )
        void discard(e);
    }
  }, 1000);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    url:
      (tls ? "wss" : "ws") +
      "://127.0.0.1:" +
      server.address().port +
      "/review/v1",
    usage,
    async stop() {
      clearInterval(cleanup);
      if (closing) return [];
      closing = true;
      const stopped = new Promise((resolve) => server.close(resolve));
      for (const ws of sockets) ws.terminate();
      for (const socket of connections) socket.destroy();
      await Promise.allSettled([...active]);
      await Promise.all([
        stopped,
        new Promise((resolve) => wss.close(resolve)),
      ]);
      const recovery = [];
      for (const e of rooms.values()) {
        await e.tail;
        if (rooms.has(e.key)) recovery.push(await discard(e));
      }
      return recovery;
    },
  };
}
