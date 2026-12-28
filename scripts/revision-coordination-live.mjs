// Opt-in integration probe. Only run against a disposable modeling review environment.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(import.meta.dirname, "..");
const app = join(root, "apps/backend");
const backend = createRequire(join(app, "package.json"));
const state = JSON.parse(readFileSync(process.argv[2], "utf8"));
const url = new URL(state.databaseUrl);
assert(["localhost", "127.0.0.1"].includes(url.hostname));
assert.match(state.dbName, /^modeling_review_[a-f0-9]{32}$/);
assert.equal(url.pathname, "/" + state.dbName);
assert.equal(state.bucket, state.dbName.replaceAll("_", "-"));
assert.equal(state.directory, "/tmp/apiora-" + state.bucket);
assert.equal(state.api, "http://127.0.0.1:3107");
const other = "http://127.0.0.1:3108";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

if (process.send && process.argv[3] === "peer") {
  assert.equal(process.env.DATABASE_URL, state.databaseUrl);
  assert.equal(process.env.APIORA_S3_BUCKET, state.bucket);
  assert.equal(process.env.NODE_ENV, "test");
  assert(
    ["localhost", "127.0.0.1"].includes(
      new URL(process.env.APIORA_S3_ENDPOINT).hostname,
    ),
  );
  // Only this forked process injects faults. Never patch the application on disk.
  const snapshot = backend(
    "./dist/src/infrastructure/storage/s3-spec-snapshot.adapter.js",
  ).S3SpecSnapshotAdapter.prototype;
  const put = snapshot.put;
  const pg = backend("pg").Client.prototype;
  const query = pg.query;
  let fault;
  let resume;
  process.on("message", (message) => {
    if (message === "resume") return resume();
    fault = message;
    process.send("armed");
  });
  snapshot.put = async function (id, source) {
    if (fault?.projectId !== id) return put.call(this, id, source);
    const { mode } = fault;
    if (mode === "before") {
      fault = undefined;
      process.send(mode);
      throw Error("Injected before upload");
    }
    const result = await put.call(this, id, source);
    if (mode === "rollback") return result;
    fault = undefined;
    process.send(mode);
    if (mode === "after") throw Error("Injected after upload");
    await new Promise((resolve) => {
      resume = resolve;
    });
    return result;
  };
  pg.query = function (...args) {
    const sql = args[0].text ?? args[0];
    const result = query.apply(this, args);
    if (
      fault?.mode === "rollback" &&
      /insert into "project_spec_revisions"/i.test(sql) &&
      args[1]?.includes(fault.projectId)
    ) {
      fault = undefined;
      return result.then(() => {
        process.send("rollback");
        throw Error("Injected after revision insert");
      });
    }
    return result;
  };
  backend("./dist/src/main.js");
} else await run();

async function until(read) {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    const result = await read();
    if (result) return result;
    await delay(120);
  }
  throw Error("Timed out waiting for an observed service condition");
}

async function run() {
  const frontend = createRequire(join(root, "apps/frontend/package.json"));
  const { build } = createRequire(
    frontend.resolve("@angular/build/package.json"),
  )("esbuild");
  const directory = mkdtempSync(join(tmpdir(), "revision-probe-"));
  const outfile = join(directory, "core.cjs");
  const core = await build({
    entryPoints: [
      join(
        root,
        "packages/studio-spec/src/collaboration/revision-coordinator.ts",
      ),
    ],
    outfile,
    // Use the same Yjs constructor in the independent test replicas and core.
    alias: {
      yjs: createRequire(
        join(root, "packages/studio-spec/package.json"),
      ).resolve("yjs"),
    },
    external: [
      createRequire(join(root, "packages/studio-spec/package.json")).resolve(
        "yjs",
      ),
    ],
    bundle: true,
    platform: "node",
    format: "cjs",
  })
    .then(() => frontend(outfile))
    .finally(() => rmSync(directory, { recursive: true, force: true }));
  const { RevisionCoordinator, AccessLost, RevisionConflict, SaveRefused } =
    core;
  const { parse } = backend("dotenv");
  const env = {
    ...parse(readFileSync(join(app, ".env"))),
    ...parse(readFileSync(join(app, ".env.secrets"))),
    ...process.env,
    NODE_ENV: "test",
    DATABASE_URL: state.databaseUrl,
    PORT: "3108",
    APIORA_S3_BUCKET: state.bucket,
    APIORA_RULESET_PATH: join(state.directory, "ruleset.yaml"),
    APIORA_LINTER_ENGINE_ID: state.engineId,
    APIORA_LINTER_SHADOW_PROJECT_IDS: "",
  };
  env.APIORA_S3_ENDPOINT ||= "http://localhost:8333";
  env.APIORA_S3_ACCESS_KEY_ID ||= "test";
  env.APIORA_S3_SECRET_ACCESS_KEY ||= "test";
  env.APIORA_S3_REGION ||= "us-east-1";
  delete env.APIORA_LINT_RULESET_VERSION_ID;
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL = state.databaseUrl;
  const { WorkspaceAdapter } = backend(
    "./dist/src/modules/workspace/spi/adapters/workspace.adapter.js",
  );
  const workspaces = new WorkspaceAdapter();
  const { resetDb } = backend(
    "./dist/src/infrastructure/database/drizzle.client.js",
  );
  const db = new (backend("pg").Pool)({ connectionString: state.databaseUrl });
  // The crash probe owns only the listener. Its parent owns both application processes.
  const isolatedHost = process.send && process.argv[3] === "transport-host";
  const child = isolatedHost
    ? undefined
    : fork(
        import.meta.filename,
        [join(state.directory, "state.json"), "peer"],
        { cwd: app, env, stdio: ["ignore", "ignore", "inherit", "ipc"] },
      );
  try {
    await until(async () => {
      if (child) assert.equal(child.exitCode, null);
      try {
        return (await fetch(other + "/v1/health/ready")).ok;
      } catch {
        return false;
      }
    });
    const tokens = new Map([[state.workspaceId, state.token]]);
    async function api(
      scope,
      path = "",
      method = "GET",
      body,
      etag,
      origin = state.api,
    ) {
      const response = await fetch(origin + "/v1" + path, {
        method,
        headers: {
          authorization: "Bearer " + tokens.get(scope.workspaceId),
          ...(body ? { "content-type": "application/json" } : {}),
          ...(etag ? { "If-Match": etag } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if ([401, 403, 404].includes(response.status)) throw new AccessLost();
      if (response.status === 412) throw new RevisionConflict();
      if ([400, 409, 428].includes(response.status)) throw new SaveRefused();
      if (!response.ok) throw Error("HTTP " + response.status);
      if (response.status === 204) return;
      const data = await response.json();
      if (data.etag) assert.equal(data.etag, response.headers.get("etag"));
      return data;
    }
    const path = (s) => "/projects/" + s.projectId;
    const content =
      "openapi: 3.1.0\ninfo:\n  title: " +
      randomUUID() +
      "\n  version: 1.0.0\npaths: {}\nx-apiora-custom: { label: '🚀' }\n";
    async function create(workspaceId, source = content) {
      const { id } = await api({ workspaceId }, "/projects/import", "POST", {
        content: source,
      });
      return { projectId: id, workspaceId };
    }
    const scope = isolatedHost
      ? { workspaceId: state.workspaceId, projectId: process.argv[4] }
      : await create(state.workspaceId);
    const id = scope.projectId;
    const normalize = (data) => ({
      content: data.content,
      revision: data.specRevision,
      etag: data.etag,
    });
    const read = async (s) => normalize(await api(s, path(s) + "/spec"));
    const put = async (s, body, etag, origin) =>
      normalize(await api(s, path(s) + "/spec", "PUT", body, etag, origin));
    const rest = (s, head, source, origin = state.api) =>
      put(
        s,
        { content: source, saveRequestId: randomUUID() },
        head.etag,
        origin,
      );
    const requests = [];
    const receipts = [];
    let lose = false;
    const port = {
      uuid: randomUUID,
      sha256,
      read,
      async authorize(s) {
        const project = await api(s, path(s));
        if (
          project.workspaceId !== s.workspaceId ||
          project.id !== s.projectId ||
          (await workspaces.findById(s.workspaceId))?.status !== "active"
        )
          throw new AccessLost();
      },
      async save(c) {
        requests.push(c);
        const ack = await put(
          c,
          { content: c.content, saveRequestId: c.saveRequestId },
          c.etag,
          other,
        );
        receipts.push(ack);
        if (lose) {
          lose = false;
          throw Error("Lost acknowledgement");
        }
        return ack;
      },
    };
    if (isolatedHost || ["transport", "hardening"].includes(process.argv[3])) {
      const { qualify } = await import("./collaboration-transport-live.mjs");
      const { TokenService } = backend(
        "./dist/src/infrastructure/security/token.service.js",
      );
      const { JwtService } = backend("@nestjs/jwt");
      const jwt = new JwtService({ secret: env.JWT_SECRET });
      const auth = new TokenService(jwt);
      if (isolatedHost) {
        const { listen } = await import("./collaboration-transport.mjs");
        const listener = await listen({
          state,
          RevisionCoordinator,
          port,
          verify: (token) => auth.verify(token),
        });
        const disconnected = once(process, "disconnect");
        process.send(listener.url);
        await disconnected;
        await listener.stop();
        return;
      }
      const probe =
        process.argv[3] === "hardening"
          ? (await import("./collaboration-hardening.mjs")).qualify
          : qualify;
      return await probe({
        state,
        verify: (token) => auth.verify(token),
        jwt,
        RevisionCoordinator,
        port,
        scope,
        create,
        read,
        rest,
        published,
        db,
        workspaces,
        tokens,
        api,
        backend,
        requests,
        loseNext: () => {
          lose = true;
        },
      });
    }
    const counts = async () =>
      (
        await db.query(
          "select (select count(*)::int from project_spec_revisions where project_id=$1) revisions,(select count(*)::int from lint_jobs where project_id=$1) jobs,published_job_id from project_lint_state where project_id=$1",
          [id],
        )
      ).rows[0];
    async function published(s, revision, version) {
      return until(async () => {
        const lint = await api(s, path(s) + "/lint");
        if (
          lint.stale ||
          lint.status !== "succeeded" ||
          lint.specRevision !== revision ||
          !lint.publicationId
        )
          return;
        const row = (
          await db.query(
            "select j.id,j.attempt_count,j.engine_id,j.ruleset_version_id,r.content_hash from project_lint_state l join lint_jobs j on j.id=l.published_job_id join project_spec_revisions r on r.project_id=j.project_id and r.revision=j.spec_revision where l.project_id=$1 and l.published_spec_revision=$2 and l.requested_job_id=j.id and j.status='succeeded' and j.generation=l.published_generation and j.ruleset_version_id=l.published_ruleset_version_id and j.policy_id=l.published_policy_id",
            [s.projectId, revision],
          )
        ).rows[0];
        if (!row || (version && version !== row.ruleset_version_id)) return;
        assert.equal(row.content_hash, sha256((await read(s)).content));
        assert.equal(row.engine_id, state.engineId);
        assert.equal(row.attempt_count, 1);
        return row;
      });
    }
    async function arm(mode) {
      const armed = once(child, "message", {
        signal: AbortSignal.timeout(15000),
      });
      child.send({ mode, projectId: id });
      assert.equal((await armed)[0], "armed");
    }
    const reached = (mode) =>
      once(child, "message", { signal: AbortSignal.timeout(15000) }).then(
        ([message]) => assert.equal(message, mode),
      );
    await published(scope, "1");
    await until(
      async () =>
        !(
          await db.query(
            "select 1 from ruleset_promotions where target_project_id=$1 and completed_at is null",
            [id],
          )
        ).rowCount,
    );
    const registry = new RevisionCoordinator(port);
    let room = await registry.open(scope);
    const baseline = await counts();
    const original = room.state.source;
    const edit = (suffix) =>
      room.submit(room.observe(), room.state.source + suffix);
    await room.flush();
    const peer = room.fork();
    try {
      peer.edit(0, 0, "# peer\n");
      room.accept(room.observe(), peer);
      assert.equal(room.state.source, peer.source);
      assert.deepEqual(await counts(), baseline);
    } finally {
      peer.destroy();
    }
    const stale = room.observe();
    edit("# alternative\n");
    const conflict = room.submit(stale, original + "# stale\n", "structured");
    assert.equal(conflict.kind, "intent-conflict");
    await room.flush();
    assert.deepEqual(await counts(), baseline);
    room.resolve(conflict, original);
    edit("broken: [");
    await room.flush();
    assert.equal(room.status, "invalid");
    const issue = room.submit(room.observe(), original + "#".repeat(500001));
    assert.equal(issue.kind, "oversized");
    await room.flush();
    assert.deepEqual(await counts(), baseline);
    room.resolve(issue, original + "# preserved 🚀  \r\n");
    for (const mode of ["before", "after", "rollback"]) {
      await arm(mode);
      const hit = reached(mode);
      await Promise.all([assert.rejects(room.flush(), /HTTP 500/), hit]);
      assert.equal(room.status, "uncertain");
      assert.deepEqual(await counts(), baseline);
      assert.equal((await read(scope)).content, original);
    }
    lose = true;
    await assert.rejects(room.flush(), /Lost acknowledgement/);
    assert.equal(room.state.committed.revision, "1");
    assert.equal((await read(scope)).revision, "2");
    await room.flush();
    assert.equal(new Set(requests).size, 1);
    const saved = room.state.committed;
    assert.equal(saved.content, original + "# preserved 🚀  \r\n");
    const row = await published(scope, "2");
    assert.equal(requests[0].contentHash, row.content_hash);
    assert.deepEqual(await counts(), {
      revisions: baseline.revisions + 1,
      jobs: baseline.jobs + 1,
      published_job_id: row.id,
    });
    console.log("Faults, rollback, replay, exact publication passed");
    async function reopen() {
      await registry.close(scope);
      room = await registry.open(scope);
    }
    await reopen();
    assert.deepEqual(room.state.committed, saved);
    edit("# unsaved\n");
    const recovery = await registry.close(scope);
    assert.equal(recovery.source, saved.content + "# unsaved\n");
    room = await registry.open(scope);
    assert.deepEqual(room.state.committed, saved);
    const patch = (body) => api(scope, path(scope), "PATCH", body);
    await patch({ currentStep: "modeling" });
    await room.refresh();
    assert.equal(room.status, "clean");
    const rule = (await api(scope, "/rulesets")).items.find(
      (r) => !r.isPlatformDefault && r.activeVersionId,
    );
    assert(rule);
    await arm("hold");
    const waiting = reached("hold");
    edit("# rule change\n");
    const selected = room.flush();
    await waiting;
    await patch({ activeRulesetId: rule.id });
    child.send("resume");
    await selected;
    assert.equal(room.status, "clean");
    await published(scope, "3", rule.activeVersionId);
    await until(
      async () =>
        !(
          await db.query(
            "select 1 from ruleset_promotions where target_project_id=$1 and completed_at is null",
            [id],
          )
        ).rowCount,
    );
    const settled = await counts();
    const base = room.state.committed;
    const earlier = requests[0];
    assert.deepEqual(
      await put(
        scope,
        { content: earlier.content, saveRequestId: earlier.saveRequestId },
        earlier.etag,
        state.api,
      ),
      saved,
    );
    await room.refresh();
    assert.equal(room.state.committed.revision, "3");
    assert.deepEqual(await counts(), settled);
    await arm("hold");
    const barrier = reached("hold");
    edit("# owner loses\n");
    const pending = room.flush();
    await barrier;
    const external = await rest(scope, base, base.content.replace("🚀", "🌍"));
    child.send("resume");
    await assert.rejects(pending, RevisionConflict);
    assert.equal(room.status, "obsolete");
    assert(room.state.source.endsWith("# owner loses\n"));
    await reopen();
    assert.deepEqual(room.state.committed, external);
    await arm("hold");
    const paused = reached("hold");
    const losing = rest(
      scope,
      external,
      external.content + "# REST loses\n",
      other,
    );
    await paused;
    const primary = new RevisionCoordinator({
      ...port,
      save: (c) =>
        put(
          c,
          { content: c.content, saveRequestId: c.saveRequestId },
          c.etag,
          state.api,
        ),
    });
    const winner = await primary.open(scope);
    winner.submit(winner.observe(), external.content + "# owner wins\n");
    await winner.flush();
    child.send("resume");
    await assert.rejects(losing, RevisionConflict);
    assert.equal(winner.state.committed.revision, "5");
    await primary.close(scope);
    await room.refresh();
    assert.equal(room.status, "obsolete");
    await reopen();
    await published(scope, "5", rule.activeVersionId);
    assert.equal((await counts()).revisions, 5);
    assert.equal((await counts()).jobs, settled.jobs + 2);
    console.log("Independent Nest races and ruleset selection passed");
    edit("# retained\n");
    await api(
      scope,
      "/projects/import",
      "POST",
      {
        projectId: id,
        content: original + "# replacement\n",
        saveRequestId: randomUUID(),
      },
      room.state.committed.etag,
    );
    await assert.rejects(room.flush(), RevisionConflict);
    assert(room.state.source.endsWith("# retained\n"));
    await reopen();
    assert.equal(room.state.committed.revision, "6");
    await patch({ title: "Revision " + randomUUID() });
    await room.refresh();
    assert.equal(room.status, "obsolete");
    await reopen();
    assert.equal(room.state.committed.revision, "7");
    await arm("hold");
    const late = reached("hold");
    edit("# old epoch\n");
    const old = room.flush();
    await late;
    await reopen();
    child.send("resume");
    await old;
    assert.equal(room.state.committed.revision, "7");
    await room.refresh();
    assert.equal(room.status, "obsolete");
    await reopen();
    assert.equal(room.state.committed.revision, "8");
    await published(scope, "8", rule.activeVersionId);
    const samples = [];
    for (let i = 0; i < 5; i++) {
      const start = performance.now();
      edit("# sample " + i + "\n");
      const accepted = performance.now();
      const save = room.flush();
      const captured = performance.now();
      await save;
      samples.push([
        accepted - start,
        captured - accepted,
        performance.now() - captured,
      ]);
    }
    console.log(
      "Admission, capture and verified flush ms",
      JSON.stringify(samples),
    );
    assert.equal((await counts()).revisions, 13);
    await published(scope, "13", rule.activeVersionId);
    const previous = room.state;
    const beforeReplay = await counts();
    const beforeRequests = requests.length;
    for (const suffix of ["# transient draft\n", "# alternate draft\n"]) {
      edit(suffix);
      room.submit(room.observe(), previous.source);
      await room.flush();
      await room.flush();
    }
    assert.equal(requests.length, beforeRequests);
    assert.deepEqual(await counts(), beforeReplay);

    lose = true;
    edit("# committed with lost response\n");
    await assert.rejects(room.flush(), /Lost acknowledgement/);
    const capture = room.state.candidate;
    const originalReceipt = receipts.at(-1);
    assert.equal(originalReceipt.revision, "14");
    assert.equal(originalReceipt.content, capture.content);
    assert.deepEqual(await read(scope), originalReceipt);
    await published(scope, "14", rule.activeVersionId);
    edit("# volatile successor\n");
    const draft = room.state.source;
    const newest = await rest(
      scope,
      originalReceipt,
      originalReceipt.content + "# independent REST\n",
    );
    assert.equal(newest.revision, "15");
    await published(scope, "15", rule.activeVersionId);
    const settledHead = await counts();
    assert.equal(settledHead.revisions, beforeReplay.revisions + 2);
    assert.equal(settledHead.jobs, beforeReplay.jobs + 2);
    await assert.rejects(room.flush(), RevisionConflict);
    assert.equal(requests.length, beforeRequests + 2);
    assert.equal(requests.at(-1), capture);
    assert.deepEqual(receipts.at(-1), originalReceipt);
    assert.equal(room.status, "obsolete");
    assert.equal(room.state.acknowledged, previous.acknowledged);
    assert.deepEqual(room.state.committed, previous.committed);
    assert.equal(room.state.source, draft);

    const incompatible = await fetch(
      state.api + "/v1" + path(scope) + "/spec",
      {
        method: "PUT",
        headers: {
          authorization: "Bearer " + state.token,
          "content-type": "application/json",
          "If-Match": capture.etag,
        },
        body: JSON.stringify({
          content: draft,
          saveRequestId: capture.saveRequestId,
        }),
      },
    );
    assert.equal(incompatible.status, 409);
    assert.equal(
      (await incompatible.json()).code,
      "SPEC_SAVE_IDENTITY_CONFLICT",
    );
    assert.deepEqual(await read(scope), newest);
    assert.deepEqual(await counts(), settledHead);
    const attempts = await db.query(
      "select spec_revision::text, attempt_count, status from lint_jobs where project_id=$1 and spec_revision in (14,15) order by spec_revision",
      [id],
    );
    assert.deepEqual(
      attempts.rows,
      ["14", "15"].map((spec_revision) => ({
        spec_revision,
        attempt_count: 1,
        status: "succeeded",
      })),
    );
    const retained = await registry.close(scope);
    assert.equal(retained.source, draft);
    assert.equal(retained.receipt.capture, capture);
    assert.deepEqual(retained.receipt.head, originalReceipt);
    assert.deepEqual(retained.observedHead, newest);
    assert.equal(retained.candidate, undefined);
    assert.equal(retained.acknowledged, previous.acknowledged);
    let failRead = false;
    const restarted = new RevisionCoordinator({
      ...port,
      async read(target) {
        if (failRead) {
          failRead = false;
          throw Error("Verification read unavailable");
        }
        return read(target);
      },
    });
    const restored = await restarted.open(scope);
    assert.notEqual(restored.state.epoch, previous.epoch);
    assert.deepEqual(restored.state.committed, newest);
    assert.equal(restored.state.source, newest.content);
    assert.equal(restored.state.receipt, undefined);
    const beforeVerification = requests.length;
    const verifiedContent = newest.content + "# verify once\n";
    restored.submit(restored.observe(), verifiedContent);
    failRead = true;
    await assert.rejects(restored.flush(), /Verification read unavailable/);
    const pendingVerification = restored.state;
    assert.equal(pendingVerification.status, "verification-pending");
    assert.equal(pendingVerification.receipt.capture, requests.at(-1));
    assert.equal(pendingVerification.receipt.head.revision, "16");
    assert.equal(pendingVerification.receipt.head.content, verifiedContent);
    assert.equal(pendingVerification.candidate, undefined);
    assert.equal(pendingVerification.observedHead, undefined);
    assert.equal(pendingVerification.acknowledged, undefined);
    assert.deepEqual(pendingVerification.committed, newest);
    await published(scope, "16", rule.activeVersionId);
    const beforeReadRetry = await counts();
    assert.equal(beforeReadRetry.revisions, settledHead.revisions + 1);
    assert.equal(beforeReadRetry.jobs, settledHead.jobs + 1);
    await restored.flush();
    assert.equal(requests.length, beforeVerification + 1);
    assert.equal(
      restored.state.acknowledged,
      pendingVerification.receipt.capture,
    );
    assert.deepEqual(
      restored.state.observedHead,
      pendingVerification.receipt.head,
    );
    assert.deepEqual(
      restored.state.committed,
      pendingVerification.receipt.head,
    );
    assert.deepEqual(await counts(), beforeReadRetry);
    await restarted.close(scope);
    console.log(
      "Historical receipt and read-only verification recovery passed",
    );
    console.log(
      "Superseded replay, no-op histories, incompatible reuse and restart passed",
    );
    const password = randomUUID(),
      slug = randomUUID(),
      email = slug + "@example.test";
    const tenant = await workspaces.create({
      name: slug,
      slug,
      email,
      status: "active",
      passwordHash: await backend("bcrypt").hash(password, 10),
    });
    const login = await api(scope, "/auth/login", "POST", { email, password });
    tokens.set(tenant.id, login.token);
    await assert.rejects(
      registry.open({ ...scope, workspaceId: tenant.id }),
      AccessLost,
    );
    const second = await create(tenant.id);
    const separate = await registry.open(second);
    const local = await registry.open(scope);
    assert.throws(() => local.submit(separate.observe(), original), /Foreign/);
    separate.submit(separate.observe(), separate.state.source + "# revoked\n");
    await workspaces.updateStatus(tenant.id, "archived");
    await assert.rejects(separate.flush(), AccessLost);
    assert.equal(separate.status, "access-lost");
    assert.equal(
      (
        await db.query(
          "select count(*)::int n from project_spec_revisions where project_id=$1",
          [second.projectId],
        )
      ).rows[0].n,
      1,
    );
    await registry.close(second);
    await api(scope, path(scope), "DELETE");
    await assert.rejects(local.refresh(), AccessLost);
    assert.equal(local.status, "access-lost");
    await registry.close(scope);
    console.log(
      "Replacement, title, epoch, tenancy, archival and deletion passed",
    );
  } finally {
    const exit =
      child?.exitCode === null ? once(child, "exit") : Promise.resolve();
    child?.kill();
    await exit;
    await db.end();
    await resetDb();
  }
}
