# Apiora — controlled volume and diagnostics UI

Campaign of 10 November 2026. No application, BPCE, CI, default heap or architecture
changes. One VU, one thread, benchmark heap 768 MiB, polling 1000 ms, worker timeout
30 s. PostgreSQL/SeaweedFS dedicated to each run; services stopped, volumes retained.
No commit/push.

## Contracts and protocol

The existing generator now accepts --variants (default 200) and --groups 0.
This reduces repetition structurally without comment padding or copying BPCE rules.
Petstore operations, parameters, responses, schemas and internal references are
retained. Both documents pass structural checkOpenApi without issues. They do not
comply with every BPCE rule: they are diagnostic-rich synthetic contracts, not a
representation of all business contracts.

| Measured size | Source bytes | Paths | Operations | Schemas | Generation               |
| ------------- | -----------: | ----: | ---------: | ------: | ------------------------ |
| 1,034 lines   |       30,692 |    13 |         19 |       6 | --groups 0 --variants 0  |
| 10,062 lines  |      304,805 |    87 |        241 |       6 | --groups 37 --variants 0 |
| 82,234 lines  |    2,448,840 |   613 |      1,819 |     206 | historical default       |
| 100,046 lines |    2,993,099 |   759 |      2,257 |     206 | --groups 373             |

Source SHA-256:

- 1,034: `225fb9dd11c86618d6e4dac3601667f7d0cb1f004de84d6f72efc94fc0033578`.
- 10,062: `88662895302e5e6cb0ba8e3ec7143f896b5d6e46406425804784fd77ea810124`.
- 82,234: `c3980131530fe41119cc54dd55851de5255adc685dc2e50e5acaa7521bac3b78`.
- 100,046: `8ad89d559c6748ac052b0171e02392179e009c51941faddd9163f28f3b8b32b2`.

Default output remains identical to the existing file, verified by SHA. Historical
filename petstore-large-10k.yaml still denotes the 82,234-line file; it is never
used as a 10k measurement in this report.

Same Business BPCE + Needs bundle throughout:
`2beb71d7e6da40f6f8c77440128e8db0313699be4729470f8b5d464deaab2fde`.
Engine unchanged from the corrected memory campaign:
`spectral-piscina-v1:18f1dbd5e33f3c94620132f65bf735f283097f33f0a2b77d22d029fcbeef64af`.

Every save changes only deterministic synthetic metadata (project-specific title
and x-k6-description), with stable info.version. Saved snapshot SHA therefore
differs from source SHA. The harness adds two lines and 108 bytes: measured small
snapshots have 1,036 / 10,064 lines and 30,800 / 304,913 bytes, verified by exact
SHA reconstruction. The script checks project, ETag, UUID, revision, generation,
primary job, snapshot SHA, bundle/version, engine, protocol, policy, complete quality
and exact publication before the next save. Three preparation jobs warm the bundle.
Measurements are not a cold-compilation profile.

## Small and medium sizes: three saves per size

| Lines  | Median PUT ms | Median wait ms | Median claim → SQL ms | Median end-to-end ms | Raw / Studio diagnostics per result |
| ------ | ------------: | -------------: | --------------------: | -------------------: | ----------------------------------: |
| 1,034  |         80.57 |         657.93 |                218.78 |              1201.00 |                         1426 / 1421 |
| 10,062 |        245.98 |         608.56 |               1736.52 |              2758.00 |                       17521 / 17516 |

Six accepted saves, six complete publications, zero HTTP error, retry, superseded
job or failure. One idempotent verification replay succeeds per run. Identities
remain exact through publication of each result, then current publication advances
normally to the latest revision.

| Lines  | PUT p95 / p99 ms | End-to-end p95 / p99 ms | Max backend / linter CPU during jobs | Max backend / linter RSS during jobs |
| ------ | ---------------: | ----------------------: | -----------------------------------: | -----------------------------------: |
| 1,034  |    81.95 / 82.08 |     1,202.80 / 1,202.96 |                         21.4 / 18.9% |                    258.7 / 447.5 MiB |
| 10,062 |  267.07 / 268.95 |     3,260.20 / 3,304.84 |                        22.4 / 144.4% |                    374.9 / 720.3 MiB |

Only three latency samples: interpolated p95/p99, no capacity conclusion. Rolling
macOS ps CPU, not pure Spectral CPU; only 5 and 10 resource samples in measured SQL
windows. RSS covers the full process and threads, not worker heap. Maxima including
preparation: backend 259.5 / 382.4 MiB; linter 448.7 / 744.9 MiB. Waiting includes
unchanged one-second polling. Claim → SQL includes S3, worker and SQL write, not
computation alone. End-to-end includes SQL/API verification and k6 diagnostic comparison.

## Large-result flow

1. Worker produces raw and studio (`apps/linter/src/worker.ts:87`), sent through
   Piscina to the consumer. Diagnostics are not uploaded to S3.
2. Job retains both JSONB arrays (`packages/lint-persistence/src/lint-job.adapter.ts:652`).
   Conditional publication copies Studio to project_lint_state (`:693`).
3. GET /lint selects the entire state, including diagnostics
   (`apps/backend/src/modules/project/spi/adapters/project-lint.adapter.ts:26`).
   The mapper reapplies Studio policy and recalculates summary over the whole
   array (`project-lint-domain.mapper.ts:11`).
4. Angular receives the full result and validates the entire array with Zod
   (`apps/frontend/src/app/features/projects/services/projects.service.ts:123`,
   `packages/contracts/src/project/project-lint.response.ts:53`).
5. The badge also requests this full result to read diagnostic count
   (`project-lint-badge.service.ts:38`). The panel retains its result, counts,
   filters and sorts the entire array before taking a slice
   (`project-linter-panel.component.ts:72`).
6. DOM starts at 20 items, adding 20 per loading request
   (`project-linter-panel.component.ts:41`, `:254`). Progressive rendering already
   exists. It is neither API pagination nor a bounded DOM window for full scrolling.

| Source        |      Raw / Studio | Stored raw JSON | Stored Studio JSON | PG raw / Studio column size | HTTP GET /lint body |
| ------------- | ----------------: | --------------: | -----------------: | --------------------------: | ------------------: |
| 82,234 lines  | 143,727 / 143,522 |    38,038,882 B |       37,986,892 B |     2,848,923 / 2,819,942 B |        36,701,861 B |
| 100,046 lines | 175,482 / 175,277 |    46,579,195 B |       46,527,204 B |     3,463,457 / 3,434,459 B |        44,962,729 B |

Stored JSON = octet_length(jsonb::text), logical representation with spaces.
Column size = PostgreSQL pg_column_size with compressed/TOAST storage; not total
table/index/WAL size. These sizes concern both job fields; latest Studio publication
also exists separately in project_lint_state. Distinguish compressed storage,
transmitted JSON and JavaScript object memory.

## Real-browser checks and HTTP reads

Two new isolated sessions, with real primary publication, then backend left running
for at most five minutes. Chromium 140.0.7339.186 test through existing Playwright
and real Angular development mode on test port 4420. API responses come from the
real backend, not diagnostic fixtures. The browser interceptor forwards GETs to
that isolated backend, blocks writes and other destinations. Zero blocked writes
observed: no mutation was attempted. The UI token is the fake token from existing
auth fixtures; only the real synthetic-workspace token is used server-side in the
proxy. Session tokens stay in private 0600 temporary files, outside this report and
publishable files.

HTTP measurement below is a Node fetch directly to NestJS, consuming the full body.
Content-Length equals measured size, Content-Encoding absent: no HTTP compression
observed. This does not evaluate the target ingress configuration. Browser timings
include the Playwright interceptor and do not simulate a production network.

| One-off measurement                                |  82,234 lines | 100,046 lines |
| -------------------------------------------------- | ------------: | ------------: |
| Headers received, from request start               |     526.07 ms |     576.65 ms |
| Body fully read, from request start                |     565.79 ms |     621.40 ms |
| Decoding/JSON.parse in measurement Node            |      44.63 ms |     162.46 ms |
| /lint downloads observed in Angular                |             2 |             2 |
| Cumulative download bytes                          |    73,403,722 |    89,925,458 |
| Initial navigation → visible panel                 |   2,619.74 ms |   2,961.45 ms |
| Error filter click → visible items                 |      30.84 ms |      11.89 ms |
| Code opening + navigation key                      |     712.62 ms |     852.54 ms |
| Diagnostic items rendered initially / after scroll |       20 / 40 |       20 / 40 |
| CDP JS heap after opening panel                    |     91.08 MiB |    108.53 MiB |
| CDP JS heap after opening code                     |    214.41 MiB |    247.76 MiB |
| Cumulative TaskDuration at panel / after code      | 1.44 / 2.16 s | 1.61 / 2.47 s |
| Maximum observed long task                         |        841 ms |      1,063 ms |

Both tests pass: full badge count, complete/non-stale result, first diagnostics
visible, accessible filter, more rows on scroll, visible editor and keyboard
navigation. For 100,046 lines, the test also checks count against the SQL job and
sum of summary counters. Autosaving an editor modification is not tested: this
review is explicitly read-only. Scrolling all 175,277 problem rows is not tested.
No evidence of long-term memory stability.

UI timings include Angular bootstrap, loading, initial Swagger and Ace, not just
diagnostic processing. Filter time measures click and visibility, not an internal
profile of the complete sort. Zod, browser JSON.parse and sorting are not timed
separately. CDP heaps are sample points, not peaks or total browser/Ace-worker RSS.
Rendering is usable after loading on this machine; main-thread pauses, full volume
and duplicate downloads are nonetheless real. No extrapolation to a smaller machine
or remote network.

Runs preparing these UI sessions themselves have complete publication without
retry: end-to-end 23.151 s / 29.919 s, claim → SQL 17.733 s / 23.961 s. The earlier
100k run at 30.594 s exceeded budget: this new run just under 30 s does not validate
an SLO. Browser rendering is measured after publication; these times are neither
added to k6 percentiles nor mixed with preparation.

## Minimal recommendation, not implemented

Keep existing progressive rendering: no bulk rendering defect for 143k/175k items
is observed because only 20, then 40 render. The demonstrated issue is mainly
repeated full loading with initial main-thread pauses. Deduplicating GETs would
reduce repeated traffic but leave individual responses of 36.7–45.0 MB.

Recommended next minimal batch: evolve reads on the same /lint endpoint:

- Summary only for badge and queued/running/degraded/failed states, without a full
  array. Global counters computed over the complete Studio set.
- Bounded first panel page, then pages through existing progressive loading.
- Each page tied to the latest complete result's published_job_id, with stable
  order, offset/limit and explicit filter. Preserve messages, positions and
  duplicates; never mix pages from two publications.
- Retain complete persisted diagnostics, history and publication protections.
  A pending/failed job does not replace the published reference serving pages.
  Handle historical results without published_job_id.
- Then measure SQL JSONB projection cost; do not promise physical reads proportional
  to page size. Reuse current storage and jobs.

No streaming, new storage, pagination, cache or application rendering change is
implemented in this batch. Validate the bounded-read protocol/contracts before
coding. No new framework, dashboard or service.

## Reproduction and validation

```sh
python3 scripts/generate-petstore-large.py --groups 0 --variants 0 --output /tmp/apiora-volume-1k.yaml
python3 scripts/generate-petstore-large.py --groups 37 --variants 0 --output /tmp/apiora-volume-10k.yaml
DATASET=large SPEC_FILE=/tmp/apiora-volume-1k.yaml VUS=1 ITERATIONS=3 APIORA_LINTER_WORKER_HEAP_MB=768 APIORA_LINTER_POLL_MS=1000 pnpm k6:local
DATASET=large SPEC_FILE=/tmp/apiora-volume-10k.yaml VUS=1 ITERATIONS=3 APIORA_LINTER_WORKER_HEAP_MB=768 APIORA_LINTER_POLL_MS=1000 pnpm k6:local
# UI session: repeat one run with its large file and ITERATIONS=1:
DATASET=large SPEC_FILE=scripts/petstore-large-10k.yaml VUS=1 ITERATIONS=1 APIORA_LINTER_WORKER_HEAP_MB=768 BENCHMARK_REVIEW=true pnpm k6:local
# Then, in another terminal, use the announced directory:
BENCHMARK_SESSION="$TMPDIR/apiora-k6-<run>/browser-session.json" E2E_PORT=4420 pnpm --filter @apiora/frontend exec playwright test diagnostics-volume.spec.ts
touch "$TMPDIR/apiora-k6-<run>/review-complete"
```

Actual commands included EXPECTED_BUNDLE_HASH and EXPECTED_ENGINE_ID guards shown
above and pnpm_config_verify_deps_before_run=false; 100k uses the file generated
in the previous campaign (/tmp/apiora-petstore-100k.yaml, SHA checked).

Results: four successful k6 runs (3 + 3 + 1 + 1 publications), two successful
real Chromium checks, small-contract structural validation passed, default generator
output unchanged, strict runner/browser-test typechecks passed, node --check and
git diff --check passed. No engine rebuild required: same binary, identity checked.
No unexecuted test presented as successful.

Local evidence retained under $TMPDIR:

- apiora-k6-1eEa0L: 1,034 lines.
- apiora-k6-8EbJG6: 10,062 lines.
- apiora-k6-R1CWJ6: 82,234 lines and UI.
- apiora-k6-05UckH: 100,046 lines and UI.

Files: run.json, job-timings.json, k6-summary.json, resources.json, logs,
diagnostic-storage.json (SQL reads of stored volumes). UI cases:
http-measurements.json, ui-measurements.json and large-diagnostics.png. Captures
were copied before the following test reset test-results. Do not publish
browser-session.json: it contains a test token.

Batch files: scripts/generate-petstore-large.py, scripts/k6/run-local.mts,
scripts/k6/README.md, apps/frontend/e2e/diagnostics-volume.spec.ts (new optional
test skipped without an explicit session), and this report. Previous batch changes
are preserved. Stop for recommendation validation.
