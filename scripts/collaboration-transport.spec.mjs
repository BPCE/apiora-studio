import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { monitorEventLoopDelay } from "node:perf_hooks";
import test from "node:test";
import WebSocket from "ws";
import { listen, origin } from "./collaboration-transport.mjs";

const workspaceId = randomUUID();
const project = randomUUID();
const dbName = "modeling_review_" + randomUUID().replaceAll("-", "");
const state = {
  dbName,
  bucket: dbName.replaceAll("_", "-"),
  api: "http://127.0.0.1:3107",
};
const deadline = () => ({ signal: AbortSignal.timeout(7000) });

test("review transport rejects activation outside an isolated test environment", async () => {
  await assert.rejects(listen({ state: { ...state, dbName: "invalid" } }));
});

test("loopback framing and resource limits", async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  let opens = 0;
  class Coordinator {
    open() {
      opens++;
      throw Error("Unexpected room");
    }
  }
  const host = await listen({
    state,
    RevisionCoordinator: Coordinator,
    port: { authorize: async () => {} },
    verify: (jwt) => ({
      role: "workspace",
      sub: workspaceId,
      exp: Math.floor(Date.now() / 1000) + (jwt === "short" ? 2 : 60),
    }),
  });
  t.after(() => host.stop());
  async function socket() {
    const ws = new WebSocket(host.url, { origin });
    await once(ws, "open", deadline());
    assert.equal(ws.extensions, "");
    return ws;
  }
  async function refused(send) {
    const ws = await socket();
    const done = once(ws, "close", deadline());
    await send(ws);
    await done;
  }
  const auth = async (ws, jwt = "test") => {
    const reply = once(ws, "message", deadline());
    ws.send(JSON.stringify({ v: 1, type: "auth", jwt }));
    assert.equal(JSON.parse((await reply)[0]).type, "authenticated");
  };
  await Promise.all([
    refused(() => {}),
    refused((ws) => auth(ws, "short")),
    refused((ws) => ws.send("partial", { fin: false })),
    refused((ws) => ws.send("x".repeat(65537))),
    refused((ws) => ws.send("{")),
    refused((ws) => ws.send(Buffer.from([0]))),
    refused((ws) =>
      ws.send(JSON.stringify({ type: "auth", jwt: "test", v: 2 })),
    ),
    refused(async (ws) => {
      await auth(ws);
      ws.send(
        JSON.stringify({
          type: "join",
          v: 1,
          project,
          workspaceId,
          seq: 0,
          epoch: "",
          vector: "",
        }),
      );
    }),
  ]);
  assert.equal(opens, 0);
});

test("flat envelope limits apply across fragments and across sockets", async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  const samples = [];
  let heap = 0,
    external = 0;
  const host = await listen({
    state,
    RevisionCoordinator: class {},
    port: {},
    verify: () => ({
      sub: workspaceId,
      role: "workspace",
      exp: Math.floor(Date.now() / 1000) + 60,
    }),
    metrics: (m) => {
      if (m.decode === undefined) return;
      samples.push(m.decode);
      const memory = process.memoryUsage();
      heap = Math.max(heap, memory.heapUsed);
      external = Math.max(external, memory.external);
    },
  });
  t.after(() => host.stop());
  const histogram = monitorEventLoopDelay({ resolution: 10 });
  histogram.enable();
  const payload = JSON.stringify({ type: "auth", v: 1, jwt: "test" }).padEnd(
    65536,
    " ",
  );
  async function socket() {
    const ws = new WebSocket(host.url, { origin, perMessageDeflate: false });
    await once(ws, "open", deadline());
    return ws;
  }
  for (const parts of [1, 16]) {
    const ws = await socket();
    const reply = once(ws, "message", deadline());
    for (let i = 0; i < parts; i++)
      ws.send(payload.slice((i * 65536) / parts, ((i + 1) * 65536) / parts), {
        fin: i + 1 === parts,
      });
    assert.equal(JSON.parse((await reply)[0]).type, "authenticated");
    ws.close();
    await once(ws, "close", deadline());
  }
  const rejected = async (send) => {
    const ws = await socket();
    const done = once(ws, "close", deadline());
    let messages = 0;
    ws.on("message", () => messages++);
    send(ws);
    await done;
    assert.equal(messages, 0);
  };
  await Promise.all([
    rejected((ws) => ws.send("a".repeat(65537))),
    rejected((ws) => {
      ws.send(payload.slice(0, 32000), { fin: false });
      ws.send(payload.slice(32000) + " ");
    }),
    rejected((ws) => ws.send(Buffer.from([0xc3, 0x28]), { binary: false })),
    rejected((ws) => ws.send(Buffer.alloc(65536))),
    rejected((ws) => ws.send("[".repeat(32768) + "]".repeat(32768))),
    rejected((ws) => {
      for (let i = 0; i < 17; i++) ws.send("x", { fin: i === 16 });
    }),
    ...Array.from({ length: 16 }, () =>
      rejected((ws) => ws.send('{"v":"'.padEnd(65536, "x"))),
    ),
  ]);
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      const ws = await socket();
      const reply = once(ws, "message", deadline());
      ws.send(payload);
      await reply;
      const done = once(ws, "close", deadline());
      ws.send("{", { fin: false });
      const timer = setInterval(() => {
        if (ws.readyState === 1) ws.send(" ", { fin: false });
      }, 400);
      try {
        await done;
      } finally {
        clearInterval(timer);
      }
    }),
  );
  await host.stop();
  histogram.disable();
  samples.sort((a, b) => a - b);
  assert(samples.length >= 24);
  console.log(
    "Envelope samples",
    JSON.stringify({
      n: samples.length,
      median: samples[Math.floor(samples.length / 2)],
      p95: samples[Math.ceil(samples.length * 0.95) - 1],
      max: samples.at(-1),
      loopP95: histogram.percentile(95) / 1e6,
      heap,
      external,
    }),
  );
  for (const value of Object.values(host.usage())) assert.equal(value, 0);
});

test("the aggregate socket budget rejects new upgrades without replacing existing sockets", async (t) => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  const host = await listen({ state, RevisionCoordinator: class {}, port: {} });
  t.after(() => host.stop());
  const sockets = await Promise.all(
    Array.from({ length: 24 }, async () => {
      const ws = new WebSocket(host.url, { origin });
      await once(ws, "open", deadline());
      return ws;
    }),
  );
  const overflow = new WebSocket(host.url, { origin });
  await assert.rejects(once(overflow, "open", deadline()), /503/);
  assert(sockets.every((ws) => ws.readyState === WebSocket.OPEN));
  assert.equal(host.usage().reservedIngress, 24 * 65536);
  await host.stop();
  assert.equal(host.usage().connections, 0);
});
