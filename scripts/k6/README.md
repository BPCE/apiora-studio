# k6: save → Piscina primary job → diagnostics

One scenario: `lint-load.js`. `run-local.mts` prepares its local target, starts
compiled applications and provides benchmark PostgreSQL reads. No business endpoint
added and no development project accessed.

## Prerequisites and functional validation

Node.js **24**, pnpm, Docker Compose and k6 installed on the host (`brew install k6`).
From the root:

```sh
pnpm exec turbo run build --filter=@apiora/linter --filter=@apiora/backend
pnpm k6:local
```

Default: **1 VU, 3 saves**, plus an idempotent verification replay. This smoke test
checks the flow; three samples do not establish production capacity. Do not run a
higher stage before review.

The launcher:

- Creates a new Compose project `apiora-k6-<UUID>` per invocation, with PostgreSQL
  and SeaweedFS, separate named volumes and dynamic loopback ports.
- Applies migrations only to this new `apiora_k6` database.
- Prepares Business BPCE + Needs from tracked fixtures without ruleset Git/network
  access or another repository copy; reuses existing S3, version-registration and
  promotion adapters.
- Starts NestJS and `apps/linter --consume` on the host with explicit `NODE_ENV=test`,
  without reading developer `.env` files, temporary storage, the same exact engine,
  one thread and no extra memory queue.
- Creates a synthetic workspace/account; k6 then creates a project per VU.
- Waits for preparation jobs/promotions to drain before measuring.
- Provides a **local, ephemeral, authenticated, SELECT-only** SQL bridge, with
  `default_transaction_read_only=on` connections scoped to the run's workspace.
- Stops only its own processes/containers at the end. Run volumes are retained,
  without `down --volumes`. No existing-data cleanup.

The launcher rejects `PROJECT_ID`, `BASE_URL` or `DATABASE_URL` in the environment.
It accepts no external target. The raw k6 script rejects non-loopback targets and
requires private parameters supplied by the launcher. `pnpm docker:up:loadtest`
now starts only manually managed dedicated dependencies; the launcher does not
need it. Do not merge `compose.loadtest.yaml` with `compose.yaml` or use
`pnpm docker:down` to manage dedicated runs. Development publication configuration
is unchanged.

## Guarantees and metrics

Every save has a new UUID, ETag/`If-Match` and deterministic bytes (run/VU/iteration).
`info.version` stays `1.0.0`. A transient HTTP retry retains exactly the same bytes,
UUID and precondition; at most 3 attempts with backoff. 409/412/428 are not silently retried.

SQL reads associate `saveRequestId`, project, revision, generation, job, YAML SHA-256,
version/bundle, engine, protocol and policy. Success requires a **primary** job,
`succeeded/complete`, and exact publication of that job in `project_lint_state`.
Visible `/lint` must be complete and non-stale, with the exact publication id,
requested job/generation and global severity counts, and no diagnostics array.
Each save reads the first 20 diagnostics; the first save per VU also checks the
second page. Ordered items, including duplicates and positions, must exactly match
the corresponding published job. The SQL bridge returns only identities while
pending; on success it derives counts and the first 40 items, never the complete
array. These success checks still scan JSONB and add benchmark-side database work.
Shadow, superseded, degraded and
failed never become successes. No freshness criterion based on `lintedAt`.

| Metric                                         | Meaning                                                                        |
| ---------------------------------------------- | ------------------------------------------------------------------------------ |
| `put_spec_ms`                                  | p50/p95/p99 for each measured PUT attempt, excluding verification replay       |
| `saves_accepted`                               | Accepted logical saves, excluding initial creation/replay                      |
| `piscina_jobs_complete`                        | Verified complete primary jobs and exact publications                          |
| `save_to_result_ms`                            | PUT start → corresponding SQL observation/API read; includes retries/polling   |
| `save_to_sql_observed_ms`                      | PUT start → exact SQL observation, before summary/page verification            |
| `claim_to_result_ms`                           | `finished_at-started_at`; S3, Piscina, transfers and SQL, not isolated CPU     |
| `lint_summary_ms` / `lint_summary_bytes`       | Uncached lightweight HTTP summary duration / response body bytes               |
| `lint_first_page_ms` / `lint_first_page_bytes` | First 20-item HTTP page duration / response body bytes                         |
| `diagnostics_verification_ms`                  | Summary/page requests and local assertions after SQL observation               |
| `postgres_queue_ms`                            | `started_at-created_at`; includes backoff with multiple attempts, not CPU time |
| `save_error_rate`                              | Save or corresponding-result failure per iteration                             |
| `save_retries` / `save_retry_rate`             | HTTP retry count / proportion of attempts leading to a retry                   |
| `job_retries`                                  | Observed additional attempts, including failed jobs                            |
| `job_outcomes`                                 | Observed target-job statuses and modes                                         |
| `idempotent_replays`                           | Verification replays with unchanged revision/generation                        |
| `lint_timeouts`                                | Exact result absent after 120 s                                                |

Functional thresholds: zero errors/timeouts/failed checks, non-empty success counters.
Provisional budgets: p95 PUT <2 s, p95 end-to-end <30 s.

Artifacts go into a temporary directory announced at the end: `k6-summary.json`,
`k6.log`, `run.json`, `resources.json`, backend/linter logs. `run.json` includes
identities and SQL summary, which **explicitly names** creation/preparation jobs
separately; useful k6 counters exclude them. `resources.json` samples `ps` every
second: RSS and ps CPU percentage, not Spectral-specific CPU. On macOS this is a
decaying average over up to one minute (`man ps`), not the full process lifetime.
Read historical fields `cpuLifetimePercent` and `maxSampledCpuLifetimePercent`
with this qualification. Linter RSS includes threads. Host processes are not under
the old Docker 2 CPU/2 GiB limits: no OpenShift extrapolation.

## Prepared stages — run only after validation

Independent runs, each with new projects/volumes:

```sh
VUS=1 DURATION=2m pnpm k6:local
VUS=2 DURATION=2m pnpm k6:local
VUS=5 DURATION=2m pnpm k6:local
# Only after stability and explicit authorization:
VUS=10 ALLOW_10_VUS=true DURATION=2m pnpm k6:local
```

These are closed-loop VUs, not a fixed arrival rate. The first measured job may be
cold or warmed during preparation; reported values must not be presented as isolated
CPU or warm steady-state measurements. No legacy scenario runs.

## Separate large-contract series

```sh
DATASET=large VUS=1 ITERATIONS=3 pnpm k6:local
```

The launcher uses `scripts/generate-petstore-large.py` in its temporary directory
without overwriting existing generated YAML. The title is stable and project-specific;
only a deterministic descriptive extension changes between saves. Small/large runs
produce separate output: do not merge their percentiles. This series does not run by default.

For memory measurement, the launcher accepts `APIORA_LINTER_WORKER_HEAP_MB`
(default 256) without changing existing-service configuration. This worker V8 limit
does not bound total process RSS. With `DATASET=large`, `SPEC_FILE` reads an explicit
local YAML. The existing generator accepts `--groups` and `--output` to prepare
other sizes in a temporary directory; default output is unchanged.

The k6 summary represents latency without complete publication as `null` with zero
samples. An absent result is never 0 ms latency. Final attempts per job remain
available in `job-timings.json`.

Controlled sizes without overwriting the existing 82,234-line contract:

```sh
python3 scripts/generate-petstore-large.py --groups 0 --variants 0 --output /tmp/apiora-1k.yaml
python3 scripts/generate-petstore-large.py --groups 37 --variants 0 --output /tmp/apiora-10k.yaml
DATASET=large SPEC_FILE=/tmp/apiora-1k.yaml VUS=1 ITERATIONS=3 APIORA_LINTER_WORKER_HEAP_MB=768 pnpm k6:local
```

These files have 1,034 and 10,062 lines respectively. Generator defaults remain
unchanged. `job-timings.json` now includes raw/Studio diagnostic counts and JSON sizes.

For read-only Chromium review, add `BENCHMARK_REVIEW=true`. The launcher keeps
isolated services up for at most five minutes after measurements and announces the
temporary directory. Its `browser-session.json` contains a synthetic-workspace token:
private file, do not publish. In another terminal:

```sh
BENCHMARK_SESSION="$TMPDIR/apiora-k6-<run>/browser-session.json" E2E_PORT=4420 pnpm --filter @apiora/frontend exec playwright test diagnostics-volume.spec.ts
touch "$TMPDIR/apiora-k6-<run>/review-complete"
```

The test forwards API reads to the isolated backend, prohibits writes/external
destinations and measures the real HTTP body and Angular rendering. It is skipped
without an explicit session. Lint generation and UI review timings are separate;
transport through the Playwright interceptor is not a production network.

## Reading delays without changing intervals

The launcher retains `job-timings.json` for measured saves only and
`queue-samples.json` for the workspace queue, sampled every second including
preparation. `EXPECTED_BUNDLE_HASH` and `EXPECTED_ENGINE_ID` reject runs differing
from the approved reference.

For a first attempt, `created_at` and `available_at` use the same PostgreSQL `now()`,
dated to transaction start: no debounce delay is introduced. Other transactions
see the job only after commit, whose exact time is not stored. `started_at` is
claim time, before S3 reads/computation. By default the consumer waits 1000 ms after
an empty claim and retries immediately after a job.

`finished_at-started_at` includes S3, Piscina and SQL recording; it is not pure
Spectral time. Worker computation start/end are not separately timestamped.
`finished_at` is written in the publication transaction before commit. k6 then
observes through SQL polling every 250 ms and reads the API. SQL durations and k6
stopwatch values must not be subtracted as if all events shared a known clock and
commit time. These observations change no consumer, lease or polling interval.

## Endurance observation (macOS)

Use the same scenario and limits with `VUS=2 DURATION=10m
BENCHMARK_ENDURANCE=true`. Keep the approved `EXPECTED_ENGINE_ID`,
`EXPECTED_BUNDLE_HASH`, explicit `SPEC_FILE`, heap and polling settings.

This optional runner mode traces Node worker creation/online/exit events through a
preload, without modifying application code or the engine identity. Successful
pool replacement must be distinguished from final process shutdown. RSS is still
whole-process memory, not worker heap usage. A lifecycle trace does not establish
memory release or successful business tasks after replacement.

The existing sampler also writes `storage-samples.json` once per minute:
PostgreSQL database/relation sizes and stored diagnostic column sizes (without
expanding full JSON), host disk availability and macOS memory pressure. Resource
and queue files are checkpointed at the same time. Samples include preparation;
use job timestamps to isolate the measured stage. Final result-size accounting
runs after resource sampling stops and is not part of measured lint latency.

The runner requests a graceful k6 stop if observed linter RSS exceeds 3 GiB,
backend RSS exceeds 2 GiB, host disk availability falls below 5 GiB, or system
memory free percentage drops below 10%. These are local benchmark safety guards,
not application limits or production sizing recommendations. `run.json` records
any safety stop. No automatic higher stage is launched.

## Temporary pipeline diagnosis

`BENCHMARK_TRACE=true` adds `trace-pipeline.mjs` as a Node preload to the isolated
linter only. The built engine files, engine id, resources and publication behavior
are unchanged. Use it with the existing pinned identity/bundle guards and
`BENCHMARK_ENDURANCE=true`, two VUs and a maximum duration of ten minutes.

`pipeline.jsonl` records monotonic phase boundaries, PID/thread, input hashes,
cache metadata, thread CPU and heap/RSS. It never logs YAML, diagnostic contents,
SQL parameters or credentials. Main-thread job ids join worker events through
snapshot hashes and time windows. Snapshot hashes may repeat during initialization;
measured saves are unique. S3 body timings end on stream completion, not headers.
Concurrent S3 reads and nested SQL/heartbeat spans must not be summed blindly.

Worker GC uses native `v8.GCProfiler` per task. `PerformanceObserver` delivery alone
is unreliable with Piscina's synchronous Atomics loop; the first diagnostic run
using that observer has no usable task-level worker GC coverage. Native profiler
records contain only GC kind, cost and heap sizes. Built-in inspector CPU profiles
are retained for three large fast references and slow tasks; data URLs are redacted.
Profiler start/stop/export adds observer overhead. The post-Spectral interval
combines mapping/filtering and observer export, and is not pure normalization time.

Host samples every approximately five seconds include OS cumulative CPU ticks,
vm_stat, swap and pressure, PostgreSQL activity/database/checkpoint statistics.
Docker statistics are sampled separately about every fifteen seconds. PostgreSQL
I/O timing remains disabled if it was disabled; zero timing fields then mean
unavailable. These observations do not measure CPU frequency, core residency or
scheduler wait. macOS powermetrics requires root and is not enabled by this runner.

After at least ten jobs above five seconds and ten below three seconds (measured
claim-to-SQL), the bridge asks each VU to park after its exact publication and API
checks. Only after both confirmations does the runner interrupt k6. Exit105 and
interrupted parked loops are reported, not passed off as a normal full-duration
run; failed thresholds still fail the runner. No accepted save is intentionally
abandoned. Without sufficient evidence the configured duration ends normally.
