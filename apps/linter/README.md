# Standalone linter — sole engine (phase 6)

Node.js 24, without NestJS or an HTTP server. PostgreSQL consumer `--consume` runs **primary** jobs and publishes complete analyses only. NestJS saves snapshots and produces requests; it no longer executes Spectral. No fallback to the historical scheduler.

From the root:

```sh
pnpm exec turbo run build typecheck test --filter=@apiora/linter
pnpm --filter @apiora/linter test:integration
pnpm --filter @apiora/linter start /path/request.json
```

The integration test starts isolated SeaweedFS 4.52 and actually runs the compiled CLI. Docker is required; no development data is used. Unit tests use compiled workers: the Turbo `test` task depends on its own `build` as well as required packages.

`request.json` contains the exact immutable references produced by existing storage:

```json
{
  "snapshot": {
    "bucket": "apiora-dev",
    "key": "projects/UUID/snapshots/SHA256.yaml",
    "versionId": null,
    "contentHash": "YAML_BYTES_SHA256",
    "byteLength": 123
  },
  "bundle": {
    "bucket": "apiora-dev",
    "key": "rulesets/bundles/MANIFEST_HASH.json",
    "versionId": null,
    "contentHash": "JSON_BYTES_SHA256",
    "byteLength": 456
  },
  "bundleHash": "MANIFEST_HASH"
}
```

In consumer mode, references come from PostgreSQL; the one-off CLI accepts the same model, never a mutable backend path. Manifest hash and transported object hash are distinct. JSON output includes raw/Studio diagnostics, engine/thread identity and cache counters useful for checks. No BPCE rule or business fixture is copied.

## Configuration

### Container for OpenShift

GitHub Actions builds the `linter-runtime` target from the same commit as the
API and frontend. It packages the compiled worker and its production
dependencies. Its default command consumes the primary queue.

The release workflow publishes all three images under the same version in GHCR.
Use the immutable image digests and the `APIORA_LINTER_ENGINE_ID` recorded in
the release notes. Configure that same value on the API and linter.

To build and check the linter locally:

```sh
docker build --platform linux/amd64 --target linter-runtime \
  -f apps/backend/Dockerfile -t apiora-linter:local .
docker run --rm --platform linux/amd64 apiora-linter:local --engine-id
```

The consumer has no HTTP listener. Verify a real job reaches `complete` before
accepting a deployment. It reads snapshots and bundles from the same S3 bucket
as the API and uses the same PostgreSQL database. The API migration Job owns
schema changes. The linter does not need the API's persistent volume.

Same S3 configuration as the backend: `APIORA_S3_BUCKET`, `APIORA_S3_ENDPOINT`, `APIORA_S3_REGION` (default `us-east-1`), `APIORA_S3_FORCE_PATH_STYLE` (default `true`), `APIORA_S3_ACCESS_KEY_ID`, `APIORA_S3_SECRET_ACCESS_KEY`. Without an explicit credential pair, the usual AWS SDK chain applies. Use SeaweedFS in development and Scality in BPCE; no development endpoint is imposed in code.

| Variable                           | Default | Purpose                                                                                     |
| ---------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `APIORA_LINTER_THREADS`            | 1       | Fixed pool capped by available CPUs, cgroup v2 quota and detected constrained-memory budget |
| `APIORA_LINTER_MAX_QUEUE`          | 0       | Additional admitted tasks, including downloads                                              |
| `APIORA_LINTER_TASK_TIMEOUT_MS`    | 30000   | Total deadline: S3, waiting and computation                                                 |
| `APIORA_LINTER_SHUTDOWN_MS`        | 30000   | Grace period before cancelling remaining tasks                                              |
| `APIORA_LINTER_MAX_SNAPSHOT_BYTES` | 8388608 | YAML byte limit                                                                             |
| `APIORA_LINTER_MAX_BUNDLE_BYTES`   | 8388608 | Transported JSON byte limit                                                                 |
| `APIORA_LINTER_CACHE_ENTRIES`      | 4       | Compiled cache per worker                                                                   |
| `APIORA_LINTER_RECYCLE_TASKS`      | 200     | Task threshold before recycling                                                             |
| `APIORA_LINTER_RECYCLE_VERSIONS`   | 16      | Distinct loaded-version threshold before recycling                                          |
| `APIORA_LINTER_WORKER_HEAP_MB`     | 256     | Per-worker V8 old-generation limit; does not bound total RSS                                |

One CPU analysis per worker. Admission occurs before I/O; saturation or recycling returns `LinterBusyError`, which the consumer must handle without over-claiming. Piscina also has a bounded queue. Timeout cancellation actually replaces the interrupted worker without parent-thread fallback. Bootstrap checks the worker file and protocol; an incomplete distribution fails startup. `SIGINT`/`SIGTERM` stop admissions, drain work, then cancel after the grace period.

## Local two-worker experiment

The existing `APIORA_LINTER_THREADS` setting controls both the fixed Piscina pool and the number of consumer loops. It defaults to **1**. To opt into two workers locally, with the usual database, S3 and exact engine identity already configured:

```sh
APIORA_LINTER_THREADS=2 pnpm --filter @apiora/linter start --consume
```

No separate consumer-concurrency setting is required. Both loops share one `Linter` and one pool, with one CPU task per thread. At most two jobs are admitted, including input downloads and result finalization; the consumer checks available pool slots before claiming. Two active consumer jobs do not necessarily mean two simultaneous Spectral calls: a job may still be reading inputs or recording its result.

Each claimed job retains its own lease token, heartbeat, abort controller and conditional finalization. Shutdown stops claims and drains admitted work. Compiled caches remain private to each thread. Recycling stops admissions and drains the whole pool before replacing it; it does not discard another worker's admitted analysis.

The configured count is rejected if CPU quota, affinity or the constrained-memory estimate cannot support it. Measure total RSS, cgroup memory and CPU throttling before sizing deployments: two worker heaps are not the process memory budget. This opt-in command changes no production default or deployment configuration.

## Integrity, cache and limits

`@apiora/lint-storage` extracts the S3 helper already used by the backend: same references, conditional writes and SHA-256 checks. Linter reads are bounded during streaming and support cancellation. Each worker rechecks both bodies; the existing loader checks the manifest, every file and Spectral dependency versions before compilation.

The bundle compiles in memory through the existing virtual filesystem, without extraction, disk cache or temporary files. The local compiled cache is a small LRU keyed by bundle/engine/resolution policy. Each task creates a new Spectral instance; diagnostic mappings are shared with the existing engine. With one task per worker, no additional compilation single-flight is needed.

Node module caches are not assumed releasable. After a task/version threshold, the entire small pool rejects new admissions, finishes admitted tasks and is recreated. Threshold overshoot is bounded by already admitted tasks. This simple approach avoids a private API for individual worker removal; it may cause brief local unavailability, offset by multiple independent consumers.

Ruleset dependencies come from the bundle, without remote fallback. Sockets and `fetch` are forbidden in the worker. Internal contract `$ref` remains supported; external `$ref` is explicitly rejected until an immutable document context is supplied. This check distinguishes ruleset imports from OpenAPI resources and does not alter BPCE rules. It is not a sandbox for hostile JavaScript.

The total memory budget must include the parent, S3 bodies in flight, inter-thread copies, compiled cache and native memory. The V8 limit alone is not complete OpenShift sizing. No production throughput or RSS budget is claimed without measurement.

## Quality and failures

Results always carry `quality: "complete" | "degraded"`:

- `complete`: Spectral finished analysis, even when diagnostics contain OpenAPI business errors.
- `degraded`: Spectral threw an exception; historical error diagnostics are retained but analysis is partial. **Never publish this result as a complete analysis.** The consumer stores quality in the job and preserves the latest published complete diagnostics; only `quality === "complete"` permits primary publication.
- Technical failure: `run()` rejects with `LinterExecutionError` or a subclass, carrying `quality: "failed"` and its cause. No complete result is fabricated.

The CLI retains JSON output for degraded analysis but exits 2; complete analysis exits 0 regardless of business errors; technical failure exits 1. Historical Spectral APIs still return the same diagnostic arrays. New structured API `lintOpenApiWithRulesetResult()` provides status without changing rules.

## Execution identity

The normal build generates only `dist/engine-version.json` with a SHA-256 fingerprint. Inputs are distributed JavaScript files from the application and executed Apiora packages, including persistence, the complete lockfile and actually resolved Spectral versions (the same minimal record used by bundle manifests). No absolute path, date, provenance archive or Git identifier. Resolution policy belongs to distributed code and final identity.

At runtime, `engine.ts` combines this fingerprint with the exact Node.js version and `RESOLVER_POLICY_ID`. The result is `spectral-piscina-v1:<SHA256>`, shared by parent, workers, cache and startup protocol. The distribution includes the JSON: sources and lockfile are not needed at launch. Missing/invalid identity prevents startup. Jobs are claimed for that exact identifier, protocol 1 and Studio policy `studio-v1`.

Deliberate trade-off: a lockfile change for another workspace also produces a new identity. Conservative separation avoids another dependency-graph analyzer. Install dependencies with the frozen lockfile before building; manually modifying distribution bytes after the build is unsupported.

## Recycling failure

Failed closure, recreation or protocol verification puts the linter in a fatal state exposed through `fatalError`, emits `linter-fatal` and attempts pool destruction. The request detecting failure rejects with `LinterFatalError`; subsequent requests receive the same failure instead of staying saturated indefinitely. Stop/restart the process; no automatic recovery framework is added. The CLI exits with failure. Callers reusing `Linter` must monitor this state and stop their consumer. A request rejected during recycling needs replay even if CPU computation finished, since no user publication has occurred. The consumer stops claims on this error and leaves the request retryable within its budget.

## PostgreSQL consumer — primary publication

After building with the frozen lockfile, use the **same Node.js 24 runtime as the deployed linter** to obtain identity:

```sh
pnpm exec turbo run build --filter=@apiora/linter
node apps/linter/dist/main.js --engine-id
```

Configure this exact value in backend **and** linter `APIORA_LINTER_ENGINE_ID`. NestJS does not import the linter application; missing/incompatible identity prevents startup. Build or Node-version changes require coordinated updates. Jobs for other builds are never silently consumed; migration to a new version must be explicit.

The backend remains sole migration owner, through `0017`. Use an isolated database for checks, never existing local data without an explicit decision. An immutable bundle must be synchronized **and promoted** before saves/checks; synchronization alone is insufficient.

With `DATABASE_URL`, S3 configuration and `APIORA_LINTER_ENGINE_ID` exported:

```sh
pnpm docker:db:up
pnpm --filter @apiora/linter start --consume
```

Run this command in a process separate from NestJS. It applies no migration and implicitly loads no `.env` file. On the host, S3 uses `http://localhost:8333`; inside the Compose network, `http://seaweedfs:8333`. This batch deploys no OpenShift service.

The backend now produces primary requests for all saves, creations, imports, selections and promotions. `APIORA_S3_PROJECT_IDS` is no longer a save switch. Filesystem projects are converted through existing durable fanout, in batches, with failure isolation and lease renewal. Historical reads remain possible before conversion. `LintTransitionService` replaces the current legacy request once with a new primary generation for the configured engine; complete diagnostics and old results are preserved. An in-flight legacy attempt is completed/fenced without legacy re-execution.

`--consume-shadow` remains only for observation tests and historical comparisons; it never publishes. The shadow producer is no longer injected in production. Historical reference implementations exist only in `apps/backend/test/support/legacy`, outside the application build.

| Variable                       | Default |
| ------------------------------ | ------- |
| `APIORA_LINTER_LEASE_MS`       | 30000   |
| `APIORA_LINTER_POLL_MS`        | 1000    |
| `APIORA_LINTER_BACKOFF_MS`     | 1000    |
| `APIORA_LINTER_MAX_BACKOFF_MS` | 60000   |

The consumer owns its Piscina pool and uses only actually available threads; SQL preparations already count as reserved slots. `MAX_QUEUE` does not allow pre-claiming extra jobs. Connections are limited to `threads + 2`, with five-second connection/SQL statement timeouts. No project/dashboard holds a transaction during S3 or Spectral execution.

The same `LintJobAdapter` shared by backend and linter handles `FOR UPDATE SKIP LOCKED`, attempt tokens, heartbeats at one-third of the lease, expiry recovery and conditional completion. Revision, original primary generation and effective version are rechecked. PostgreSQL time and token are checked after lock waits. Lease loss cancels analysis; an old worker can no longer record its result.

Heartbeats continue during result encoding and catalogue/project lock waits. Before taking the job lock, finalization stops the timer, awaits any pending renewal and renews once more. The final SQL fencing check rolls back the result and any staged publication if the lease expires during persistence. A transient heartbeat query failure is logged and retried on the next tick; it never authorizes a publication without a valid lease.

Raw and Studio results are stored in `lint_jobs` with `result_quality`. `complete` becomes `succeeded`, `degraded` stays terminal `degraded`, and technical failure becomes `failed` or returns to `queued` if transient and within budget. In primary mode, only a complete, still-current analysis updates `project_lint_state` in the job-completion transaction. Degraded, failed and pending states preserve the previous complete publication. In shadow mode, no path modifies that state. Completion APIs reject jobs of the wrong mode.

S3 429/5xx, network problems, timeouts and worker failures are retried with exponential backoff and jitter between 50 and 100% of the capped delay. Missing/corrupt objects, incompatible bundles and degraded analyses are not automatically retried. The `max_attempts` budget is the primary request's, five by default; crashes count too. Expiry waits a base backoff before recovery. No counter is silently reset.

SIGTERM/SIGINT interrupts polling and new claims, maintains heartbeats for accepted tasks, then drains/cancels within the grace period. Interrupted tasks return to waiting with fencing if the lease is still valid; otherwise expiry permits recovery. SIGKILL simply leaves the lease to expire. Completion SQL remains bounded by its timeout in addition to the CPU grace period.

`@apiora/lint-persistence` centralizes existing schemas and operations; the backend re-exports them to preserve imports. Related definitions/FKs remain intact, without a truncated project table or second queue. **Only `apps/backend` generates, stores and runs migrations.** The linter never calls the migrator, including at bootstrap. Only tests apply backend migrations to isolated containers.

Historical shadows remain readable. OpenShift sizing/deployment remains outside this batch.

## Projectless checks and parity history

`POST /oas/check` returns **202** with `{jobId,status,quality,expiresAt,result}`. `GET /oas/check/:jobId` is restricted to the owning workspace. The existing Angular client polls and displays as complete only a `succeeded/complete` result. Same `lint_jobs` queue, leases/retries/fencing, verified S3 snapshot and immutable bundle version; no fake project. UUID `requestId` makes retries idempotent within the workspace; reuse with different content is rejected (409).

Tickets expire after 24 h (410, then 404 after purge). Small cleanup bounded to 25 rows/minute deletes tracked temporary objects, then rows, without touching active leases. S3 unavailability leaves the row retryable at the next cleanup. S3 writing always precedes PG insertion: no job references an absent snapshot. A crash between these steps can leave a `checks/` orphan. Plan an S3 lifecycle rule dedicated to this prefix with a delay longer than 24 h, e.g. two days, without deleting project snapshots/bundles; the backend does not replace bucket policy. This batch does not install the rule on SeaweedFS. No generic collector.

Six Business BPCE fixtures and historical primary/shadow pairs remain testable without reactivating legacy in NestJS:

```sh
pnpm --filter @apiora/linter test:integration
pnpm --filter @apiora/backend test:integration --runInBand --testPathPatterns=ruleset-catalogue
# Read-only historical pairs; candidate identity and DATABASE_URL required.
pnpm --filter @apiora/linter start --compare UUID1 UUID2
```

The comparator retains input identity checks, duplicates and separate position comparison. No parity is invented for old analyses without complete evidence. The HTTP suite now tests NestJS → S3 snapshot/PG transaction → Piscina primary daemon → conditional publication, then projectless checks and expiry. Historical workers serve only as test references; no legacy publisher is registered in the NestJS graph.
