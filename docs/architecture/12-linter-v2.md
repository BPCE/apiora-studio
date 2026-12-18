# Lint engine v2 — target architecture

> Phase 6 decision (5 November 2026): `apps/linter` with Piscina becomes the only analysis engine. The NestJS scheduler and runner are removed from the production build in this phase; no application rollback to legacy is planned. Later references to a legacy rollback window/epoch describe the original plan and are superseded by this decision. The transition uses the existing monotonic generations, exact engine identity, lease tokens and current request, without adding an epoch for a mode that will not be reactivated. Previous complete diagnostics and jobs are preserved. Projectless `/oas/check` analyses also use `lint_jobs`, with an S3 snapshot, immutable bundle, a 202/polling response and a 24-hour expiry. See the [implementation report](../validation/linter-v2/phase-6.md).

Original status: detailed proposal for review, 16 October 2026. Architectural decisions approved; implementation had not started at that point. See the [migration plan](./13-linter-v2-migration.md).

## 1. Reference and invariants

Documentary reference: `apiora-lint-audit.md`, the report supplied by the user on 16 October 2026, audited revision `3ace7fb8b8041a16f5ef0522eb846830663203cd` ([original audit](./apiora-lint-audit.md)). Local audit findings do not prove deployment behaviour. Hypotheses H01–H03 still require verification. The audit proposals are analysis material, not instructions to change business behaviour.

Invariants:

1. An acknowledged save references available immutable bytes and a durable PostgreSQL request.
2. An analysis identifies its exact snapshot, document resources, complete bundle, engine and diagnostics policy.
3. An attempt that has lost its lease cannot publish or modify its replacement attempt.
4. Only the request still expected may replace current diagnostics. Completion time never proves freshness.
5. A concurrent save cannot silently overwrite a revision it has not read.
6. No Spectral computation, S3 download or Git import takes place inside an open SQL transaction.
7. The latest complete diagnostics remain available while work is pending or technical failures occur.
8. Builds start from sources and the lockfile; behaviour found only in a local `dist` is never adopted implicitly.

## 2. Monorepo integration and responsibilities

The pnpm workspace already covers `apps/*` and `packages/*`; Turbo orders builds through `^build`. The root requires Node >=24, the backend uses a pinned Node 24 image, and PostgreSQL 16 and Drizzle are already present. `pnpm deploy` and injected workspace dependencies provide the distribution model. Root `dev` scripts, explicit Dockerfile copies and CI workflows will need to include the new packages.

| Component                   | Responsibility                                                                                                   |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `apps/frontend`             | Existing Angular session, saves with an expected revision, diagnostics and freshness display                     |
| `apps/backend`              | Workspace authorization, validation and saving, catalogue and promotion, job production, read API                |
| `apps/linter`               | Node 24/TypeScript process without NestJS; claims, leases, downloads, Piscina, publication and queue maintenance |
| `packages/lint-protocol`    | Pure types, input identities, statuses, protocol versions and technical errors; no NestJS/Drizzle dependency     |
| `packages/lint-persistence` | Shared Drizzle protocol schemas and producer/consumer transactions; depends on Drizzle and `pg`, never NestJS    |
| `packages/oas-spectral`     | Hermetic compilation and Spectral execution; task entry point usable by Piscina                                  |
| `packages/oas-diagnostics`  | Existing mapping, summary and Studio filter, with a versioned policy                                             |
| `packages/contracts`        | HTTP contracts for the frontend; no leases or SQL details                                                        |

The two proposed packages correspond to two real boundaries: infrastructure-free protocol and SQL persistence shared by both applications. No generic queue framework, message bus or universal repository abstraction. Useful ports cover atomic saving, immutable storage, request submission and engine execution. Backend use cases remain in their modules; adapters implement these ports. The domain no longer reconstructs a path from `storageRoot` to run Spectral.

**Sole migration owner: `apps/backend`.** Its `drizzle.config.ts` remains the entry point, `schema.ts` re-exports shared schemas, and `apps/backend/drizzle` retains the full history. The deployment migration Job runs once before the applications. Neither `apps/linter` nor the shared package generates or runs migrations on startup. Existing project tables remain backend-owned; the shared package references their identifiers without importing business classes. Foreign keys to these tables are declared in the backend integration schema, through named Drizzle constraints or a generated and reviewed migration; they remain present in the database. An integration test checks the effective schema.

Network ports: backend 3000, frontend 8080 and PostgreSQL 5432 remain unchanged. No HTTP trigger endpoint between backend and linter. The linter uses PostgreSQL and S3; an internal port 9090 may expose only `/live`, `/ready` and `/metrics`, without a public Route. This port is configurable and reserved for operations.

## 3. Save concurrency and editing

### What is actually delivered

`11-studio-spec-session.md` describes one session per tab, shared by the form, Ace and Swagger, with a 600 ms debounce and `concatMap`. `06-realtime-collaboration.md` describes the multi-client Yjs target, not an existing CRDT guarantee. The local queue does not protect two tabs or two users. The Angular local revision and `info.version` are not persisted revisions.

### Current PUT: optimistic concurrency

GET spec returns content, `specRevision` (a bigint serialized as a decimal string) and an opaque ETag for the project and revision. PUT requires `If-Match` and a stable UUID `saveRequestId` for retries. The API preserves its YAML content and adds response metadata. Missing precondition: 428 after the coordinated client switch; stale precondition: 412. Project access is checked before returning any revision.

Sequence:

1. Authorize and validate YAML and metadata as today; check limits. Prepare the snapshot and frozen resources, then upload outside a transaction.
2. Open the transaction and lock the project row. First check for a save with the same `saveRequestId`: same request fingerprint => return its original acknowledgement; different fingerprint => idempotency conflict.
3. Check the expected revision under lock. Otherwise roll back without changing the project or scheduling lint.
4. Increment `specRevision`, insert the revision, update the current pointer and metadata, increment the lint generation and insert the job in the same transaction. Existing business uniqueness constraints remain the final authority.
5. Commit, then acknowledge with revision and generation. Do not use a simple preliminary check followed by an unconditional UPDATE.

Of two saves based on r7, only one creates r8; the other receives 412. A retry after a lost response finds r8 through `saveRequestId`, even if r9 now exists. A later identical save with another identifier may be acknowledged without a new revision if it is based on the current revision and all metadata/resources match; this shortcut is optional and excluded from the first increment.

The frontend assigns the precondition when sending from the queue, after the previous acknowledgement. It does not replace a session edited since submission with the received response. On 412, it suspends persistence, keeps the draft and `beforeunload` guard, displays the conflict and allows explicit resolution. No GET followed by automatic full-YAML merging, and no retry forcing the new revision. A save error must not permanently terminate the queue subscription. This targeted change protects existing editing without rewriting its business logic.

### Compatibility with the Yjs target

The same commit port persists a consistent CRDT document snapshot after merging updates; conflicts are not shown on every keystroke. The persister supplies a base revision and CRDT snapshot identity. After a lost CAS, it resynchronizes durable updates and recomputes the snapshot before retrying; it never renumbers old YAML. Multiple persisters must therefore share durable updates or a fenced room owner. A Yjs state vector alone cannot reconstruct the document. Adding this CRDT infrastructure is outside the lint migration; a future collaboration module must satisfy this contract before enabling multi-pod writes. Exceptional REST replacement must go through the active room or be rejected to avoid diverging from the Y.Doc.

## 4. Target PostgreSQL schema

Indicative names become contracts in phase 1. Dates use `timestamptz`, SHA-256 hashes use hexadecimal, identifiers use UUIDs and counters use bigint. S3 references include key, hash, size and a nullable `versionId`, depending on bucket versioning. The S3 ETag is not an application hash.

| Table / extension        | Essential columns and constraints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects`               | Add `spec_revision bigint NOT NULL DEFAULT 0`; `current_spec_revision` pointer represented by this counter; existing business constraints preserved                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `project_spec_revisions` | PK `(project_id, revision)`; `workspace_id`, `save_request_id`, `request_hash`, `expected_revision`, `acknowledged_generation`, `acknowledged_job_id`, `snapshot_key`, `snapshot_version_id`, `snapshot_hash`, `snapshot_bytes`, `logical_uri`, `resource_manifest`, `created_at`; unique `(project_id, save_request_id)`; cascading project FK                                                                                                                                                                                                                                                                                                                                                                                         |
| `ruleset_versions`       | `id` PK, `ruleset_id` catalogue FK, `bundle_hash`, `manifest`, `object_key`, `object_version_id`, `object_hash`, `object_bytes`, `entry_path`, `git_commit`, `source_provenance`, `validation_engine_id`, `created_at`; unique `(ruleset_id, bundle_hash)`; immutable validated version                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `rulesets`               | Add `active_version_id`, nullable during backfill, and `catalogue_epoch bigint`; promotions serialized by a catalogue row lock; no mutation of version bytes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `lint_jobs`              | `id` PK; `workspace_id`, `project_id`, `generation`, `spec_revision`, `ruleset_version_id`, `engine_id`, `policy_id`, `protocol_version`, `publication_epoch`, nullable `promotion_id`, nullable `shadow_of_job_id`, `publication_mode` (`shadow`/`primary`), `reason`, `status`, `available_at`, `attempt_count`, `max_attempts`, `lease_owner`, `lease_token`, `lease_expires_at`, `created_at`, `started_at`, `finished_at`, `last_error_code`, `last_error_summary`, `result_quality`, `result_diagnostics`, `result_summary`; unique `(project_id, publication_mode, generation)` for primary, unique `(shadow_of_job_id, engine_id, policy_id)` for shadow, partial unique `(promotion_id, project_id)`; revision and version FKs |
| `project_lint_state`     | Existing columns preserved; add `requested_generation`, `requested_job_id`, `published_generation`, `published_job_id`, `published_spec_revision`, `published_ruleset_version_id`, `published_engine_id`, `published_policy_id`, `publication_epoch`, `expected_engine_id`, `expected_policy_id`; historical diagnostics retained                                                                                                                                                                                                                                                                                                                                                                                                       |
| `ruleset_promotions`     | `id`, `ruleset_id`, `from_version_id`, `to_version_id`, `catalogue_epoch`, `cursor_project_id`, `status` (`pending`/`running`/`done`), lease/token, `created_at`, `completed_at`; durable batched relint progress                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

`lint_jobs` serves as both the durable request and result record: no second lint outbox. `ruleset_promotions` is necessary for durable fanout without a transaction locking all projects. No attempt table initially; a counter, latest failure and correlated logs suffice. Job retention keeps necessary history and jobs referenced by current state.

Indexes: partial queue index `(engine_id, available_at, created_at, id)` on `status='queued'`, partial recovery index `(lease_expires_at, id)` on `running`, `(project_id, created_at)` for investigation, FK and S3 reference indexes needed for cleanup, and project selection by `active_ruleset_id`. Hash fields have format checks, counters are >=0, leases are required only for `running`, and a complete result is required for `succeeded`. Cross-table constraints that cannot be expressed by CHECK are enforced in shared transactions and tested against a real database.

For shadow, the generation does not modify the primary request; a shadow identity derives from the primary job and candidate engine, with dedicated uniqueness. Project state references primary exclusively. Activating v2 increments `publication_epoch` under lock and creates a new request; each primary job carries the epoch of its owning mode. This also protects against old consumers during rollback.

## 5. Jobs, transactions and publication

### States and error policy

`queued → running → succeeded | degraded | failed | superseded`. A transient failure returns `running → queued` with a deferred `available_at`; `attempt_count` increments at every claim, including after a crash. Exponential backoff with jitter, configurable cap and budget; initial proposal: 5 attempts and 1–60 s backoff, to validate through measurement. An operator retry creates a new generation rather than silently resetting history.

- `succeeded`: complete analysis, even with OpenAPI business errors.
- `degraded`: rule exception allowing only partial diagnostics; these remain attached to the job and do not replace the latest complete result. Do not automatically retry a deterministic exception.
- `failed`: permanent error or exhausted budget (invalid bundle, missing dependency, incompatibility). Timeouts may be retried within the budget.
- `superseded`: outdated request; its result may be kept for investigation, with no publication.

The v2 wrapper distinguishes an engine exception from a business diagnostic. It preserves existing adaptations, notably operationId, in the partial record; no BPCE function is tightened without reproduction and review.

### Claim and lease

A short transaction selects eligible jobs using `FOR UPDATE SKIP LOCKED`, marks them `running`, assigns an owner and new UUID token, increments the attempt and returns their identities. Filters include supported protocol and `engine_id`: an old pod cannot consume a job intended for a new engine. No transaction remains open during Spectral execution.

The pool parent renews the lease through an UPDATE conditional on `(id, status=running, lease_token)` and an unexpired lease, using PostgreSQL time. Proposed starting values: 60 s lease, 15 s heartbeat, 120 s task deadline. Total download duration is bounded separately. These are starting values, not measured SLOs. An SQL outage removes publication capability; the parent attempts cancellation and ignores late results.

A multi-consumer sweep recovers expired `running` jobs under lock: back to queued if budget remains and the request is current, otherwise failed/superseded; it clears the old token. A job whose lease has just expired cannot renew or publish even before the sweep.

### Conditional publication

Common lock order: project, lint state, job. Claims lock jobs only; terminal operations follow this order, inserting the catalogue lock as specified below. An initial SELECT may identify the project without a lock, then values are reread under lock.

In a terminal transaction:

1. Lock project, state and job; check token, running status and a still-valid lease.
2. Check that `requested_job_id`, generation and `publication_epoch` match, that the project revision is the analyzed revision, and that effective catalogue version, engine and expected policy match.
3. Resolve the effective version from explicit project selection or the platform default under a shared catalogue lock. A promotion takes an exclusive lock on the same row. The order for all producers/publishers is project → catalogue → state → job; promotion alone locks the catalogue without subsequently taking a project lock. This closes the window between promotion and fanout.
4. Store result and status. For a complete, current primary result, atomically update diagnostics, summary, timestamp, published identities and succeeded status. A complete outdated result becomes superseded. For shadow, store only the job result.
5. Single commit. A lost commit response is resolved by rereading the job; no blind republication.

Every save, selection change, manual relint or promotion relint creates its generation under the project lock. Retrying an identical request finds its job. The most recently completed result has no inherent priority.

GET lint exposes current fields plus `status`, `requestedGeneration`, `publishedGeneration`, `specRevision`, `rulesetVersionId`, `isStale` and a bounded public technical error. `isStale` also compares the effective catalogue version to immediately signal a promotion whose fanout has not reached the project. Existing diagnostics remain displayable with their published identity. Polling targets the acknowledged generation, continues if a new request supersedes it and stops at a terminal state of the current request; an old timestamp no longer stops polling. On polling expiry, display “analysis pending” or the known error, without inventing success. Workspace authorization remains in the backend.

## 6. Snapshots and complete lifecycle

```mermaid
sequenceDiagram
  participant F as Angular
  participant B as Backend
  participant S as S3-compatible object storage
  participant D as PostgreSQL
  participant L as Linter
  participant P as Piscina / Spectral
  F->>B: PUT YAML + If-Match + saveRequestId
  B->>S: PUT verified immutable snapshot
  B->>D: CAS commit revision + metadata + job + current request
  B-->>F: revision + generation
  L->>D: Claim + lease
  L->>S: GET exact snapshot and bundle
  L->>P: task with immutable paths, hashes and logical URI
  P-->>L: diagnostics + quality + identity
  L->>D: Result transaction + conditional publication
  F->>B: GET lint
  B->>D: Read request and latest result
  B-->>F: diagnostics + status + freshness
```

Snapshot: exact UTF-8 bytes of the persisted YAML, including Studio extensions as today. Immutable keys under a workspace/project prefix and content identity; no job uses a `latest` key. A document package may include neighbouring files and a resolution manifest; its bytes and logical URIs are included in its fingerprint. Signed URLs serve only transport and are never document URIs.

Migration v1: internal `#/...` references are allowed; external references only if their resources are materialized and frozen before commit through an explicit import policy. An uncaptured external URI blocks the affected save/import with a clear error; never an implicit fetch during analysis. Before activation, the corpus inventories existing usage: every project using external resources must be converted or supported through capture, not silently deprived of diagnostics.

The resolver accesses only the document package and identified builtins. The logical URI is stable, independent of temporary paths, and preserves the name/relative path for overrides. Introducing this URI may change some diagnostics (A11): an intentional change to document in the corpus.

## 7. BPCE bundles: content, promotion and cache

Business keeps `main-businessapi-release-ruleset.yaml` and the Needs overlay; the Arazzo variant is not substituted. Final severities, inheritance and disabled rules define reference behaviour.

### Reproducible construction

1. Import a Git source explicitly resolved to a commit and verify the actual checked-out commit. The current `--branch` helper is not proof of SHA support; plan to fetch/check out the resolved commit. Network import occurs in the backend or its administrative execution, never in the analysis pool.
2. Copy the complete required tree, including overlays, and inventory every transitive YAML/JS dependency, implicit function, auxiliary file and HTTP resource. Vendored modules are bundle files even if a comment mentions a CDN.
3. For package imports, prefer vendored/bundled dependencies resolved from a lockfile and explicit integrity values during import. Do not copy arbitrary workstation `node_modules`. Spectral builtins come from the pinned engine image and belong to `engine_id`. Reject graphs whose dynamic imports or filesystem/network access cannot be bounded; no fallback CDN download.
4. Produce a standalone executable package and manifest: sorted POSIX relative paths, size and SHA-256 per file, entry point, overlay, resources, dependencies and integrity values, format version and preparation tool. The canonical hash excludes absolute paths, mtimes and archive ordering; store the archive byte hash separately. Including every delivered file is simpler and safer than a partial `extends` traversal.
5. Validate graph closure and compile/run probes without network access, then upload the immutable object. Only then insert a validated database version. Failure leaves the active version unchanged.

Bundler resolution must be explicitly local; replacing `fetch` alone does not guarantee JS functions will not perform their own I/O. Accepted functions are approved internal code, checked during import and tested offline. NetworkPolicy restricts pod egress to required services; threads are not a sandbox against hostile JavaScript. Unverifiable imports are rejected without claiming static proof of all JavaScript purity.

### Promotion and consumers

Synchronization creates a candidate version. Promotion changes `active_version_id` and inserts `ruleset_promotions` in a short catalogue transaction. The platform default follows the same mechanism; every default change also creates a durable event for projects without an explicit selection. Synchronization without promotion triggers no relint. Rules rollback means explicitly promoting an older version, producing a new event and new jobs.

Fanout scans consuming projects in batches, checks their selection and effective version under project/catalogue locks, then increments the generation and inserts the job in a transaction with cursor progress. Uniqueness of `(promotion_id, project_id)` in request identity prevents double fanout after a crash. Successive promotions do not reimpose an old version: each batch resolves the current effective version and may coalesce to it. New projects and selection changes already create a request for the current version. Multiple producers can work with leases; no complete in-memory list is required. Only one batch is active per promotion; its row is locked after projects/catalogues in the checkpoint transaction, with token validation. Projects in a batch are locked in sorted UUID order. Operations taking multiple catalogue rows also lock them in a stable order. Platform default changes use a dedicated SQL coordination lock for the default, taken before catalogue rows by every operation resolving that default.

### Cache

The parent materializes archives in a temporary directory, checks hash/size/manifest and path/symlink restrictions, then installs locally through rename to a content-addressed directory. Downloads for the same hash share a single-flight promise. Installed version files are never rewritten.

Each worker maintains a bounded LRU of compiled `Ruleset` instances keyed by `(bundle_hash, engine_id, resolver_policy_id)`, with single-flight. A new Spectral instance is created per task. Module paths contain the hash; a query string on the JS entry alone does not invalidate its transitive imports. ESM/CJS caches cannot be fully released through LRU eviction: recycle workers after a configurable versions/tasks/memory threshold, only between tasks. The disk cache has a separate budget; active versions are pinned by reference counts, with no eviction during compilation/execution.

JS closures may survive in Ruleset/modules: A→A, A→B→A, permutations and multiple workers are mandatory tests. If contamination is reproduced, isolate/recycle the affected bundle or fix the function after review; no preventive business rewrite. Invalidation means a new identity, never a synchronized global reset across pods.

## 8. Non-atomic boundaries and recovery

| Failure window                    | Possible state                                          | Recovery                                                                                                   |
| --------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Interrupted snapshot/bundle PUT   | Missing/incomplete object or abandoned multipart upload | Bounded retry; multipart abort and lifecycle; check hash before SQL reference                              |
| Successful PUT, no SQL commit/412 | Orphan object                                           | Retry with stable identity; deferred cleanup, never immediate deletion that could break a concurrent retry |
| Successful commit, lost response  | Existing save/job                                       | Reread by saveRequestId / request identity; same acknowledgement                                           |
| S3 reads unavailable after commit | Durable unexecuted job                                  | Transient retry; never publish empty diagnostics                                                           |
| Missing/corrupt object            | Unexecutable reference                                  | Visible technical failure and alert; restore exact bytes if available, never substitute latest             |
| Pod dies after claim/computation  | Running job without renewal                             | Expired lease, budget and new token; old attempt fenced out                                                |
| Ambiguous publication commit      | Result may already be published                         | Reread job/state; idempotent commit                                                                        |
| Promotion committed before fanout | New catalogue, some old jobs                            | Check effective version on GET/publication; durable fanout resumes from cursor                             |
| Project deleted during upload/job | Orphan object, invalid FK or deleted job                | Reject commit/publication, best-effort cancellation, deferred cleanup                                      |
| Interrupted SQL/S3 GC             | Object pending deletion still present                   | Durable tombstone, idempotent deletion then finalization; never the reverse                                |

GC cannot simply list S3 and check the database once. A maintenance registry `lint_storage_objects` (`object_key` PK, `version_id`, `hash`, `state` live/deleting/deleted, `created_at`, `delete_after`, `gc_token`), introduced with retention, serializes reference creation and marking for deletion under the same SQL identity. A tombstoned object cannot receive a new reference; a retry waits or recreates it under a new immutable key. The grace period exceeds allowed upload/retry durations, with rechecking and deletion by VersionId when available. GC stays disabled until this protocol is implemented and tested. S3 lifecycle does not arbitrarily delete referenced versions. Versions needed by active jobs, current diagnostics or rollback are retained.

## 9. Resources, security and operations

Piscina remains a local computation mechanism; PostgreSQL is the queue. One CPU task per worker; claims never exceed actually available slots, with a small bounded prefetch initially set to zero. Thread count is configurable and capped by available CPUs/quota and memory budget after reserving space for the parent and downloads. Do not rely solely on host CPU count. No throughput is claimed before corpus measurements.

The parent handles I/O, heartbeats and backpressure. Deadlines interrupt tasks for real; test cancellation semantics of the pinned Piscina version and replace workers if necessary. No Spectral fallback on the backend or parent thread when a worker is missing. Validate worker entry point and protocol at startup; readiness fails for an inconsistent distribution. SIGTERM: stop claims, maintain leases during the grace period, complete or cancel tasks, and allow unfinished work to be recovered; no infinite await.

Separate frontend/backend/linter deployments. Images built from sources and lockfile, support for arbitrary user IDs, read-only rootfs, bounded and writable tmp/emptyDir, internal CAs, injected secrets, no Git on linter startup. Total connection pool = sum across replicas and services, with migration/operations headroom. Linter SQL permissions: read required identities and perform authorized queue/result/state operations, no catalogue administration or project metadata changes. Linter S3 permissions are read-only; separate GC has deletion rights.

JSON logs correlated by job/project/revision/bundle/engine/attempt, without YAML, tokens or signed URLs. Metrics: queued depth and age, running jobs, preparation/computation/publication durations, lease recovery, retries, technical errors, supersessions, cache hits/misses/evictions, RSS and CPU time. No project ID metric label. Export compatible with Prometheus/internal collection; configurable tracing without mandatory SaaS. Readiness = valid protocol/build and ability to consume; liveness = live parent loop, without systematic restarts on S3 outages. HPA based on age/depth and resources after measurement, subject to PostgreSQL connection limits.

## 10. Audit traceability and trade-offs

| Audit   | Target response                                           | Validation                                                        |
| ------- | --------------------------------------------------------- | ----------------------------------------------------------------- |
| A01     | Clean build, provenance and complete package              | Phase 0; ESM/CJS export smoke tests and actually loaded worker    |
| A02/A03 | Immutable versions, provenance, preset/Needs promotion    | Changed commit, same paths, new hash and relint                   |
| A04     | Generation, revision, epoch, publication CAS and polling  | v1/v2 barriers and ruleset changes                                |
| A05     | Save CAS and snapshots with job commit                    | Two concurrent PUTs, failure at each boundary                     |
| A06     | Immutable bundle and atomic reference promotion           | Reader during sync, two promotions                                |
| A07     | SQL queue, leases and retries                             | Kill/restart, concurrent consumers                                |
| A08     | Bounded content-based cache, single-flight                | Cold/warm, A→B→A, evictions                                       |
| A09     | Complete JS graph and portable hash                       | Transitive-only change, bundle relocation                         |
| A10     | Durable promotion fanout                                  | Sync/promote without another save                                 |
| A11     | Logical URI and fixed resolver                            | Neighbouring refs and overrides, reviewed intentional differences |
| A12     | Separate degraded/failed, preserve latest complete result | Sync/async exceptions and incomplete OAuth                        |
| A13     | Verified worker availability, no implicit fallback        | Missing worker, missing internal dependency                       |
| H01–H03 | Hermetic inputs, purity corpus, runtime manifest          | No incident attribution without evidence                          |

Trade-offs: uploading first adds save latency and recoverable orphans; promotion fanout is asynchronous but freshness is immediately verifiable; duplicate computations are possible while publication remains protected; offline analysis requires preparing external resources; multi-client PUT conflicts need explicit resolution until Yjs; module caches require recycling even with an LRU. Retention, quotas, SLOs and connectivity to the telemetry collector will be quantified through measurement and configuration without changing these invariants.
