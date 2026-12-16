# Lint engine v2 — migration and validation

> Phase 6 decision (5 November 2026): `apps/linter` with Piscina becomes the only analysis engine. The NestJS scheduler and runner are removed from the production build in this phase; no application rollback to legacy is planned. Later references to a legacy rollback window/epoch describe the original plan and are superseded by this decision. The transition uses the existing monotonic generations, exact engine identity, lease tokens and current request, without adding an epoch for a mode that will not be reactivated. Previous complete diagnostics and jobs are preserved. Projectless `/oas/check` analyses also use `lint_jobs`, with an S3 snapshot, immutable bundle, a 202/polling response and a 24-hour expiry. See the [implementation report](../validation/linter-v2/phase-6.md).

Original status: proposed plan for review, 16 October 2026. Eight phases retained, numbered 0 to 7. This document creates neither application code nor SQL migrations. References: [target architecture](./12-linter-v2.md) and the separately supplied `apiora-lint-audit.md` audit dated 16 October 2026.

## Execution rules

Each phase requires a reviewed diff and its tests before proceeding. New paths below are planned, not already created. A phase may have dependencies while remaining verifiable with its own fixtures. No pre-existing build, mutable remote branch or unidentified deployment diagnostics provide a reliable reference.

Schema changes are additive. The backend remains sole owner of `apps/backend/drizzle` and migrations. The linter migrates nothing. Historical diagnostics are neither erased nor artificially attributed to a known revision/bundle. BPCE business fixes are separate from engine extraction, justified by reproduction and recorded as intentional differences.

After implementation approval, phase 0 may change tooling, tests and packaging; it delivers neither Piscina nor new business behaviour. Commands described here were planned, not executed when drafting the documents.

## Phase 0 — establish the executable and Business BPCE corpus

Goal: address A01 before any v2 comparison and obtain a reference attributable to sources. No pool found only in local `dist` is backported.

### 0.1 Preserve evidence and initial state

Record Git SHA and checkout state, Node/pnpm versions, lockfile hash, Node resolution of ESM/CJS exports, checksums of actually loaded artifacts and worker entries. Archive old `dist` artifacts as evidence outside the reference sources before rebuilding. Record the same identities in each accessible environment, including image digest and execution mode; no access means unverified, never parity.

Affected files: new `scripts/lint/provenance.mjs`, validation report under `docs/validation/linter-v2/phase-0.md`, `.github/workflows/ci.yml`. The report describes available evidence and limits without copying secrets or the full environment.

Acceptance: distinguish the source-based one-off runner from the custom pool observed in the audited dist. The manifest includes actually resolved paths and hashes, not just Git SHA.

### 0.2 Rebuild cleanly in an isolated checkout

Create an ephemeral checkout at the reviewed SHA without `dist`, Turbo caches or local rulesets. Install the frozen lockfile, build packages from sources, then the backend. Phase 0 changes must be in the replayed commit/patch: do not test only an old HEAD while claiming to have tested the current diff.

Affected files: `packages/oas-spectral/package.json`, `tsup.config.ts`, new packaging tests; `apps/backend/Dockerfile`, `.dockerignore`, root scripts and workflows only if probes demonstrate a defect. Do not introduce a new runner at this stage.

Probes: ESM imports and CJS require, real off-thread execution with a small input and local ruleset, consistent index/worker protocol, package deployed through `pnpm deploy`. Instrument the harness to prove which worker runs: success possibly produced by fallback is insufficient. Also check the backend image built without workstation artifacts. Characterize A13 here; remove its functional behaviour with engine v2 unless a separate fix is approved.

Acceptance: build without initial dist, distributed and loaded worker; manifests from two rebuilds consistent in source/dependency identity and behaviour. Sourcemaps may include checkout paths: do not require identical hashes for every byte without documented normalization. Require behavioural identity, relevant executable files and explained provenance.

### 0.3 Freeze the effective Business bundle

Capture the bundle actually selected by the backend, including catalogue, Business release, Needs, implicit functions, `.mjs`, `imported/`, auxiliary resources and engine builtins. Record Git commit, entry and file manifest with hashes; a Business name or cache manifest alone is insufficient. Compare platform cache and catalogue for A02/A03.

Target source: `main-businessapi-release-ruleset.yaml` + Needs overlay, not the Arazzo variant. If environments have different bundles, keep separate references, then obtain approval for the canonical bundle. A `main` branch is not an oracle.

Planned files: `tests/fixtures/lint-business/bundle/`, `bundle-manifest.json`, `provenance.json`. If internal dependency redistribution requires separate storage, keep an immutable object in an internal registry with a hash and controlled retrieval procedure; no mutable retrieval in parity tests.

Acceptance: offline replayable corpus, portable hash under two roots; changing only a transitive JS module or Needs changes identity. Unresolved imports identified before freezing. External dependencies frozen during preparation with recorded provenance.

### 0.4 Build the diagnostics corpus

Minimum fixtures: valid Business contract; info/paths/operationId/model/security/documentation/extension violations; Needs and `x-apiora-*`; incomplete OAuth; missing operationId; inheritance and disabled/re-enabled severities; invalid YAML/OpenAPI accepted or rejected at the correct boundary; generic info/hint and `apiora-` diagnostics; frozen internal/external `$ref`; filename-dependent override; large contract and output >2,000 diagnostics. Add representative anonymized contracts if available, without making them a prerequisite for synthetic fixtures.

For each case, store exact YAML, chosen source URI, snapshot hash, bundle hash, engine/lockfile/policy, diagnostics before filtering and Studio diagnostics after filtering, summary, normal/exception result and capture command. The current reference comes from the runner rebuilt from sources, not divergent dist. A second dataset may represent an identified deployment; do not merge them.

Canonicalization: sort `(code, severity, path, message)` tuples while retaining duplicates and original fields; compare positions separately where exposed. Do not neutralize messages, severities or paths to force parity. Distinguish ordering, mapping, filtering and engine errors. A v1 result may conceal an exception: record it without making it a success oracle.

Planned files: `tests/fixtures/lint-business/specs/`, `expected/`, `cases.json`, `intentional-differences.json`, `scripts/lint/capture-business-corpus.mjs`, `verify-business-corpus.mjs`, `packages/oas-spectral/vitest.parity.config.ts` and `src/business-parity.spec.ts`.

Each intentional difference has a case, cause (e.g. A11/A12), precise before/after, review link and approval; no global wildcard. Tests and CI never automatically regenerate goldens.

Acceptance: zero unexplained differences. Replay the same corpus A→A, A→B→A and in different orders; cold repeatability, then warm if the tested v1 path retains a cache. Document contamination as a defect; do not fix it in goldens without review.

### 0.5 Make validation standalone and CI-ready

The current `vitest.setup.ts` prepares a Git cache with default ref `main`. Create a separate parity configuration without this network setup; do not claim existing `pnpm test` is already hermetic. Existing Git tests use a local fixture repository where possible; any remaining network test is explicitly separate from the parity gate.

Existing preparation/check commands, run in the isolated checkout:

```sh
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm build
pnpm --filter @apiora/oas-spectral typecheck
pnpm --filter @apiora/backend build
pnpm --filter @apiora/oas-diagnostics test
pnpm --filter @apiora/backend test --runInBand
```

Commands for tooling **planned for phase 0**, with interfaces defined by this plan:

```sh
node scripts/lint/provenance.mjs --output /tmp/apiora-lint-provenance.json
node scripts/lint/capture-business-corpus.mjs --manifest tests/fixtures/lint-business/cases.json --output /tmp/apiora-business-candidate
node scripts/lint/verify-business-corpus.mjs --manifest tests/fixtures/lint-business/cases.json
pnpm --filter @apiora/oas-spectral exec vitest run --config vitest.parity.config.ts
pnpm --filter @apiora/backend deploy --prod /tmp/apiora-backend-phase0
node scripts/lint/verify-business-corpus.mjs --manifest tests/fixtures/lint-business/cases.json --deployed-root /tmp/apiora-backend-phase0
```

Capture writes to a candidate output, never `expected/` by default. Verify fails for an absent/incomplete corpus, network fetch, unapproved provenance difference or unapproved mismatch. `--deployed-root` resolves the package from that distribution without returning to the workspace.

Existing container and regression checks:

```sh
docker build --no-cache -f apps/backend/Dockerfile -t apiora-backend:phase0 .
pnpm --filter @apiora/backend test:e2e --runInBand
pnpm test:front
pnpm test:front:e2e
```

Prerequisites: Docker for the image and PostgreSQL Testcontainers; e2e environment as documented in `apps/backend/test/README.md`; Playwright and configuration per `apps/frontend/e2e/README.md`. No production data access. Add a worker smoke test inside the image through a read-only mounted harness; building an image alone does not prove off-thread execution. Backend/frontend suites are end-of-phase regression checks, repeated only when justified by a change.

Exit deliverable: report of actually executed commands, results, artifacts/provenance, approved corpus and intentional differences. Blocking phase 1 gate: A01 explained and build understood; Business corpus frozen and replayable; no unexplained business divergence. Evidence from inaccessible environments remains an explicit limit.

## Phase 1 — pure protocol, additive schema and transactions

Dependency: approved phase 0. Introduce `packages/lint-protocol` and `packages/lint-persistence`; schemas, identities and transactions without NestJS. Add revisions, versions, jobs, lint-state extensions and promotions per the architecture. Plan primary/shadow epoch and promotion idempotency. One integrated schema and migration history, owned by the backend.

Files: new packages (`package.json`, `src`, TypeScript/build/Vitest configuration), `apps/backend/src/infrastructure/database/schema.ts`, affected schemas, `apps/backend/drizzle.config.ts`, future migrations under `apps/backend/drizzle`, `pnpm-workspace.yaml` if required, lockfile and scripts/Docker builds.

Real PostgreSQL tests: simultaneous claims do not take the same job; only one of two saves on the same base is acknowledged; the same saveRequestId replays the same acknowledgement; precondition and metadata are atomic; old publication is rejected; expired token rejected even before reaping; reclaimed attempt protected from old callback; idempotent terminal commit. Test FKs, partial indexes, project deletion, bigint counters and upgrade from a schema with historical diagnostics.

Planned commands: persistence-package Vitest tests with Testcontainers, backend Jest tests, `db:generate` then `db:migrate` on an ephemeral database, migration diff inspection. Never `db:push` in production.

Acceptance: additive migration without data loss, protocols importable without NestJS, one migration owner; transactions proven before connecting the user flow. Reversal: old applications tolerate added columns; no drop.

## Phase 2 — immutable saves and frontend/backend concurrency

Dependency: phase 1. Implement the immutable-object port and S3 adapter, logical URI and document package. Initialize bootstrap versions from the Business bundle frozen in phase 0, and other effective bundles needed by enabled projects, without remote promotion; phase 3 generalizes management. Connect save CAS and metadata/revision/request transactions behind per-project activation. GET spec reads the PostgreSQL pointer for migrated projects. All content producers (create, import, save, replacements if any) use the same protocol.

Files: `apps/backend/src/shared/ports/storage.port.ts` or a distinct immutable port, `infrastructure/storage/*`, configuration/tokens; `modules/project/domain/use-cases/{save-project-spec,create-project,import-project}.use-case.ts`, adapters/ports/mappers/API; `packages/contracts/src/project/*`; frontend `projects.service.ts`, session, persist host and save queue; `put-project-spec.e2e.spec.ts`, `project-sync.spec.ts`; Compose for local test S3.

Do not extend the existing generic port into a universal S3 SDK; the new port expresses immutable PUT/verified GET, not local paths. Inventory non-lint features still dependent on the filesystem and adapt them to read the pointer before multi-pod activation. Any local mirror is a projection, never authority or a durability guarantee.

Tests: lost PUT response, two pods/two clients on the same base, late save, Angular queue after 412/network error, preserved draft, no GET/merge resurrecting YAML; S3 failures before/after upload and SQL before/after commit; external references; consistent content/metadata reads. Test the shared contract for a future CRDT persister without implementing Yjs.

Acceptance: acknowledgement implies durable snapshot and job; no silently lost save; old lint remains usable through a temporary adapter materializing the accepted revision without reading a mutable path. Reversal: stop enabling new projects; keep S3/CAS reads and durable production for migrated projects. Never return to the old filesystem writer.

## Phase 3 — complete bundles and durable promotion

Dependencies: phases 1–2. Import/validate standalone bundles, portable hashes and JS closure; add versions and explicit promotion. Backfill catalogue/presets from effective bytes without implicit remote sync or overwriting historical bundles. Remove mutable environment fallback for enabled projects. Promotion event and fanout with a durable cursor.

Files: ruleset import helpers, `sync-ruleset.use-case.ts`, ruleset create/update, platform seed, catalogue ports/adapters, `packages/oas-spectral/src/resolve-ruleset.ts`, new manifest/resolver helpers, contracts/admin UI distinguishing sync from promotion, local bundle/Git tests.

Tests: transitive-JS-only change; implicit functions; external packages without a lock; unbounded dynamic imports; prohibited CDN; relocated bundle; archive path traversal/symlinks; two CAS promotions; reader paused during sync; version rollback; interrupted/resumed fanout; successive promotions and projects added during fanout; default change; promotion without save triggers lint.

Acceptance: analysis without resolution network access, complete graphs, known source identity, Business+Needs preserved; new effective version immediately prevents old publication. Reversal: promote an earlier version, never overwrite its bytes.

## Phase 4 — linter application and Piscina

Dependencies: phases 1–3. Create a process without NestJS with bootstrap/config/shutdown, PostgreSQL/S3 adapters, claim/reaper/heartbeat, Piscina pool and worker. Verified disk cache, bounded compiled LRU and recycling for module caches. New Spectral per task; quality statuses and typed errors; no main-thread fallback.

Files: `apps/linter/{package.json,src,tsconfig.json,vitest.config.ts,Dockerfile}`, `packages/oas-spectral/src/*`, exports and `tsup.config.ts`, root package/scripts/Turbo, Docker copies of shared packages, configuration/environment examples without secrets.

Tests: phase 0 corpus identical before/after filtering; A→B→A, transitive imports and single-flight; saturated cache and protected eviction; simulated OOM/crash, timeout/real interruption, lost lease, SIGTERM shutdown, exhausted retry budget; missing worker versus missing internal dependency; unavailable DB/S3; saturated pool without over-claiming. Check memory across distinct versions, not only LRU counters.

Acceptance: zero unapproved differences, parent responsive to heartbeats, effective backpressure and recovery without late publication. Reversal: stop v2 consumers, retain jobs; no v2 publication authority yet.

## Phase 5 — parallel observation and parity

Dependency: phase 4. Enable shadow production for the same immutable revisions and bundles as the current engine. The old scheduler no longer works directly on a mutable file for observed projects; use a temporary bridge consuming durable requests and executing runner v1, or materialization strictly tied to the job. The bridge already applies shared publication transactions and the epoch. This adaptation is required before switching; leaving the old unconditional upsert running in parallel would be unsafe.

Files: `run-project-lint.use-case.ts`, `project-lint-scheduler.service.ts` (scope restriction), lint port/adapter, new legacy bridge, job producer, comparison commands under `scripts/lint`, observation dashboards/configuration.

Tests: comparison by snapshot/bundle/policy tuple, never latest-result versus latest-result; concurrent legacy primary and v2 shadow; backend crash after save; preserved historical diagnostic; promotion during comparison; explicit engine-quality differences; reproducible exportable samples without sensitive content.

Acceptance: observation duration/volume agreed before running on real volumes; zero unexplained regression, every exception and intentional difference reviewed, shadow unable to modify project state. Reversal: disable shadow; retain the durable protected primary flow.

## Phase 6 — v2 publication and frontend reads

Dependency: approved phase 5. Switch per project/cohort under lock, increment epoch and create a v2 primary request; version the expected engine and policy. Extend GET lint and polling to read status/generation/freshness. Preserve display of latest complete diagnostics and badges with a stale indicator, including degraded/failed states.

Files: `project-lint-state.schema.ts`, lint adapters/mappers/models, `get-project-lint.use-case.ts`, DTOs/contracts, `project-linter-panel.component.*`, badge/polling services, existing API/frontend tests.

Tests: pause v1, save v2, reject v1 publication; ruleset change without save; two replicas; degraded result does not replace latest success; old timestamp does not stop polling; visible deadline expiry; reject legacy active after switch; rollback epoch then reject late v2 callback; anonymized public errors.

Acceptance: editor and diagnostics navigation retain functional behaviour, explicit freshness, no loss of historical diagnostics. Rollback: new epoch and legacy request through the protected bridge, never reactivation of the old unrestricted upsert. Immutable storage and CAS remain.

## Phase 7 — OpenShift, load and deferred retirement

Dependency: approved phase 6. Deliver separate images and OpenShift manifests (new `deploy/openshift/` unless internal conventions prevail), development Compose and S3 tests, single migration Job, probes, requests/limits, emptyDir, RBAC/NetworkPolicy/secrets, metrics and graceful shutdown. Measure the corpus and representative loads before setting threads/HPA/quotas/SLOs.

Files: frontend/backend/linter Dockerfiles as needed for UID support, `compose.yaml`, `.github/workflows/{ci,publish-image}.yml`, `scripts/k6/lint-load.js`, manifests and operations documentation. Preserve current ports; no HTTP linter trigger service.

Tests: arbitrary UID/read-only rootfs, multiple consumers, rolling update with two engines, protocol compatibility, kill before/after claim/publication, DB/S3 outage, backlog/drain, connection limits, bounded disk/cache, large-contract and diagnostic load, GC invariants with tombstones and upload retries. Restore objects/database consistently in a recovery exercise.

Acceptance: metrics and alerts usable in BPCE infrastructure, SLOs and budgets based on documented measurements, no shared local volume as the source of truth. Remove memory scheduler and legacy bridge only after an approved rollback window; destructive migrations and historical purging are outside this initial delivery. GC disabled until its protections are validated. Reversal: compatible previous image and controlled epoch; never a partial table restore that erases accepted revisions.

## Overall exit matrix

| Guarantee                          | First evidence | Switch gate                          |
| ---------------------------------- | -------------- | ------------------------------------ |
| Consistent sources/executable, A01 | Phase 0        | Rebuilt package/image smoke tests    |
| Business, filter and Needs parity  | Phase 0        | Phase 4 corpus + phase 5 observation |
| Safe concurrent saves              | Phase 1        | Phase 2 API/frontend                 |
| Durable jobs, leases and fencing   | Phase 1        | Phase 4/7 process crashes            |
| Frozen JS imports and resources    | Phase 0/3      | Phase 4 hermetic execution           |
| Fresh publication                  | Phase 1        | Phase 6 API/UI interleavings         |
| Promotion and relint               | Phase 3        | Phase 5/7 fanout/recovery            |
| Historical diagnostics retained    | Phase 1        | Phase 6 migration and rollback       |
| Bounded resources and operations   | Phase 4        | Phase 7 load/OpenShift               |

No cell means a test has run. Each phase review replaces predictions with actual results and remaining limits.
