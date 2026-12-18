# Apiora — memory failures and large-contract budget

Measurements from 10 November 2026. One linter process, one Piscina thread, 1 VU,
one measured save per run. PostgreSQL and SeaweedFS isolated per run, volumes
retained and containers stopped. No existing environment changed. No application
default, CI, BPCE rule, timeout, publication or architecture change. No commit/push.

## Reliability fix

`apps/linter/src/consumer.ts` recognizes `ERR_WORKER_OUT_OF_MEMORY`, including when
wrapped in `cause`. Identified OOM is permanent: `last_error_code=worker-out-of-memory`,
failed quality, no retry under identical conditions. Logs include the native code,
job, project, revision, engine and attempt. Fencing and publication transactions
are unchanged; previous complete diagnostics remain visible. Transient PostgreSQL/
network errors and timeouts retain bounded retries. A worker exit without an
identified OOM cause remains recoverable: do not invent a memory cause for any crash.

Two tests added to existing integration: real worker OOM, replacement by Piscina
and success of the following contract; injected OOM after primary claim, job failed
after one attempt, published state unchanged, then a new job processed. Existing
PostgreSQL/S3 retry, lease, fencing, recycling and BPCE corpus tests also pass.

Angular: two Chromium regressions using existing API mocks pass for running → failed,
with and without historical diagnostics. The failure message is visible, no
aria-busy spinner remains, and historical diagnostics are preserved. No Angular
functional change needed. These tests do not claim to reproduce the complete
PostgreSQL/S3 flow in a browser or render 175,277 diagnostics.

## Metrics correction

- `job_retries` increments observed `attempt_count` differences before distinguishing
  success/failure. Permanent failure no longer discards observed retries.
- `run.json` now also exposes `jobRetriesFromPostgres`, calculated from durable
  attempts for measured saves, independently of k6 successes.
- `handleSummary` retains the flat metrics format and replaces empty publication
  trend values with null and samples=0. An absent trend stays absent. Success/error
  counters retain their thresholds, so failed analysis does not make a run pass.
  An empty latency threshold is not validation.
- The summary is written by handleSummary; no more --summary-export producing
  zeros for trends without samples.

The 256 MiB case confirms one attempt, zero publication, null complete latency.
A no-HTTP k6 self-test through stdin confirms null for an empty trend and retention
of 123 ms for one complete sample. SQL attempts remain authoritative after an
observation timeout or generator interruption.

## Inputs and protocol

Source `scripts/petstore-large-10k.yaml`: **82,234 lines, 2,448,840 bytes**,
613 paths, 1,819 operations, 206 schemas, extensively reused internal references.
SHA-256: `c3980131530fe41119cc54dd55851de5255adc685dc2e50e5acaa7521bac3b78`.
This generated Petstore is synthetic; its 10k filename does not reflect actual size.

The existing generator now accepts --groups and --output. Default output retains
the SHA above. The --groups 373 variant produces **100,046 lines, 2,993,099 bytes**,
759 paths, 2,257 operations and the same 206 schemas.
SHA-256: `8ad89d559c6748ac052b0171e02392179e009c51941faddd9163f28f3b8b32b2`.
No artificial comment padding to reach a round line count.

Same Business BPCE + Needs bundle throughout:
`2beb71d7e6da40f6f8c77440128e8db0313699be4729470f8b5d464deaab2fde`.
Engine for all post-fix runs:
`spectral-piscina-v1:18f1dbd5e33f3c94620132f65bf735f283097f33f0a2b77d22d029fcbeef64af`.
Identity differs from the previous diagnosis because the consumer build changed;
there is no engine variation between heap configurations in this campaign.

Node 24.15.0; polling 1000 ms; task timeout 30000 ms; snapshot limit 8 MiB;
HTTP 15 MiB; memory queue 0; cache 4 entries; recycling at 200 tasks.
The benchmark rewrites the title with project identity and adds x-k6-description.
Source content is identical across the three heaps, but saved bytes and hashes
vary between runs only through those synthetic metadata fields. Every ack and
publication is checked by project, revision, generation, SHA, immutable version,
bundle, engine, policy and protocol, with ETag and UUID. Three preparation jobs
warm the bundle before the measured save. Cold compilation duration is therefore
not isolated in these measurements.

## Actual results

| Lines / heap MiB |  PUT ms | Claim → SQL result ms | Save → result ms | Max linter RSS MiB |    Raw / Studio | State / k6     |
| ---------------- | ------: | --------------------: | ---------------: | -----------------: | --------------: | -------------- |
| 82,234 / 256     | 1391.23 |              11276.50 |      unavailable |              673.5 |           — / — | failed / 99    |
| 82,234 / 512     | 1393.56 |              21554.79 |         26901.00 |             1442.8 | 143727 / 143522 | succeeded / 0  |
| 82,234 / 768     | 1417.19 |              20281.69 |         25561.00 |             1503.5 | 143727 / 143522 | succeeded / 0  |
| 100,046 / 768    | 1734.18 |              24886.38 |         30594.00 |             1589.5 | 175482 / 175277 | succeeded / 99 |

One measurement per configuration: no capacity percentile or confidence interval.
Singleton p50/p95/p99 values are equal and do not form a distribution. Complete
duration above = PUT start → SQL + API checks, including diagnostic reads and
comparison, excluding pause and verification replay. Claim → SQL includes S3,
worker and recording, not Spectral alone. Preparation/compilation/parsing/Spectral
are not timed separately. Run preparation takes about 20 s, including draining
initial intents; it does not measure bundle compilation time.

At 100,046 lines, publication completes in one attempt, but k6 fails the end-to-end
p95 `<30 s` budget (30.594 s). This is neither OOM nor the 30 s worker timeout:
claim → SQL takes 24.886 s. Do not present the run as fully validated. The script
also includes two large-result reads and a sorted diagnostic comparison; do not
attribute its full duration to the worker. No 1024 MiB test: 768 MiB already yields
complete results. No 5/10 VU runs.

The three analysis-success runs have one attempt, zero retries, zero superseded,
an empty final queue and publication of the exact job. At 256 MiB: one attempt
then failed, 14 complete revision-1 diagnostics retained, no revision-2 publication.
All leases are released at the end. Initial claim waits were approximately
1.167 / 1.256 / 1.236 / 1.107 s respectively.

Max backend RSS: 750.1 / 744.3 / 731.2 / 757.8 MiB in table order.
Linter ps CPU peaks: 393.7 / 242.6 / 186.3 / 237.7% in table order, preparation
included. Multiple runtime/GC threads may consume CPU despite only one simultaneous
Spectral analysis. RSS is sampled every second and includes preparation, processing
and publication; brief peaks may be missed. It covers the full process and threads,
not worker heap. Worker heap peak is not instrumented. macOS ps CPU is a rolling
measure, not pure Spectral CPU; raw samples are retained.

## Memory contributors and conclusion

The 256 MiB heap limit is insufficient for this case: OOM is directly reproduced,
and 512/768 MiB allow complete analysis. This proves neither a leak nor an identical
requirement for all contracts with the same line count.

Result volumes are significant:

- 82,234 lines: 143,727 raw / 143,522 Studio diagnostics; PostgreSQL JSON
  38,038,882 raw bytes and 37,986,892 Studio bytes.
- 100,046 lines: 175,482 raw / 175,277 Studio; JSON 46,579,195 raw bytes and
  46,527,204 Studio bytes.
- Distinct `(code, severity, path, message)` tuple counts equal raw counts in
  both cases: no explosion of exact duplicates.
- OWASP string-limit / string-restricted each produce about 30,900 / 37,900
  diagnostics; integer-limit-legacy about 22,400 / 27,500. Their volume contribution
  does not establish their share of CPU time.

Parsing, resolved representations of many references, raw + filtered results,
inter-thread transfer and SQL/API serialization are contributors to consider.
BPCE rules are neither disabled nor changed. No specific rule is proven to dominate
CPU, and no excessive cache retention or leak is demonstrated: CPU/heap profiling
and long repetition would be needed before recommending targeted optimization.

Recycling/availability: the OOM regression demonstrates worker recovery and following
task processing. Existing recycling/shutdown tests pass. Large runs do not cross
200 tasks; they do not validate steady state or recycling cost at this volume.
No linter-fatal event in the four runs' logs.

Provisional sizing to validate under cgroups, not an applied configuration:
**one worker per pod, 768 MiB heap, 2 GiB memory request, 3 GiB memory limit**,
with a CPU budget around 2 cores to test. Observed linter peak near 1.55 GiB justifies
headroom above 768 MiB. The pod also includes native overhead and possible sidecars.
More workers require measurements, not heap × threads. CPU cost and end-to-end
budget still need qualification under the target resource limits; functional success for this
single contract does not certify a general 100k-line SLO.

## Commands and validation

```sh
pnpm --filter @apiora/linter build
pnpm --filter @apiora/linter typecheck
pnpm --filter @apiora/linter test
pnpm --filter @apiora/linter exec vitest run test/s3.integration.spec.ts
E2E_PORT=4420 pnpm --filter @apiora/frontend exec playwright test project-sync.spec.ts --grep 'terminal lint failure'

# Sequential runs, not a concurrent loop; ITERATIONS=1 in every case:
DATASET=large VUS=1 ITERATIONS=1 APIORA_LINTER_WORKER_HEAP_MB=256 pnpm k6:local
DATASET=large VUS=1 ITERATIONS=1 APIORA_LINTER_WORKER_HEAP_MB=512 pnpm k6:local
DATASET=large VUS=1 ITERATIONS=1 APIORA_LINTER_WORKER_HEAP_MB=768 pnpm k6:local
python3 scripts/generate-petstore-large.py --groups 373 --output /tmp/apiora-petstore-100k.yaml
DATASET=large SPEC_FILE=/tmp/apiora-petstore-100k.yaml VUS=1 ITERATIONS=1 APIORA_LINTER_WORKER_HEAP_MB=768 pnpm k6:local
```

Actual commands also included explicit polling 1000, EXPECTED_BUNDLE_HASH and
EXPECTED_ENGINE_ID guards for subsequent runs and pnpm_config_verify_deps_before_run=false.
Compiled applications were reused without rebuilding between the four configurations.

Results: linter build/typecheck passed; 28 unit tests passed; 30 PostgreSQL/S3
integration tests passed, including six Business BPCE references; two Chromium
tests passed; two no-network k6 summary assertions passed; strict runner typecheck
and git diff --check passed. Default generator check: SHA identical to the existing
file without overwriting it.

Tooling incidents, not hidden: first browser launch impossible because Chromium
was absent, followed by installation of the required browser; an initial assertion
on global request count also counted independent badge polling. It was removed:
assertions target panel visual state and diagnostics. First k6 stdin self-test had
an unresolved relative import, then reran with an absolute path. Prettier was absent
at root, then reran through the frontend package providing it. No dependency or
lockfile change.

## Local evidence and batch files

Artifacts are local under $TMPDIR, not files to publish as-is:

- `82,234 / 256`: `$TMPDIR/apiora-k6-fVRSs1`; job `4a157df7-51b7-4998-a6f6-33f0b3e240c9`; snapshot SHA `0dd3b8d4003a767812e1abc5921cefd1cbe98de9f3a2b20134092e5183d43159`.
- `82,234 / 512`: `$TMPDIR/apiora-k6-Z3MLv5`; job `c6eeac61-87ab-4ea5-977d-2f55ad843ebd`; snapshot SHA `bad15eaf97428a01d184d0e76e30c27070fa5e70eb74da4a0e02ebae870a00fb`.
- `82,234 / 768`: `$TMPDIR/apiora-k6-BD5iVw`; job `13587d21-28dc-4fbd-84b9-9d360568d8f0`; snapshot SHA `e09d8a15fc0eda07e14b0c7b534502edd3e9a0a5d3d65b68e6b457e5d68ccf49`.
- `100,046 / 768`: `$TMPDIR/apiora-k6-mO0YaD`; job `535453d2-39a9-4814-9029-30f0884b914d`; snapshot SHA `8d7aba711279ba3550ce054be268ced6580de3d0851a1c9a485d15711eb6d607`.

Each directory contains run.json, k6-summary.json, job-timings.json, resources.json,
queue-samples.json, logs and diagnostic-counts.json read from isolated PostgreSQL.
Both large 768 MiB cases also contain diagnostic-volume.json.
Chromium captures are in apps/frontend/test-results, ignored by Git.

Files changed in this batch:

- apps/linter/src/consumer.ts
- apps/linter/test/consumer.spec.ts
- apps/linter/test/s3.integration.spec.ts
- apps/frontend/e2e/project-sync.spec.ts (tests only)
- scripts/k6/lint-load.js
- scripts/k6/run-local.mts (already present and untracked before this batch)
- scripts/k6/README.md
- scripts/generate-petstore-large.py
- docs/validation/linter-v2/performance-memory.md (this report)

Other pre-existing repository changes are preserved. Stop for review.
