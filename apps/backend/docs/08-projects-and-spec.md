# Projects and OpenAPI spec

## Purpose

A **project** is a REST API design in a workspace. Its **OpenAPI contract** is a **single file** on disk (`spec.yaml`). Teams can create, import, read, and replace it via REST today; **Yjs collaboration** is planned.

## Implemented vs planned

| Feature | Status |
|---------|--------|
| `POST /projects` + initial `spec.yaml` | Implemented |
| `POST /projects/import` (YAML/JSON, create or replace) | Implemented |
| `GET` / `PUT /projects/:id/spec` | Implemented |
| `PATCH /projects/:id` (metadata, sync `info.title`) | Implemented |
| `GET /projects/:id/lint` (Spectral cache) | Implemented |
| Lint after create / import / put (async, 400 ms debounce) | Implemented |
| Yjs + WebSocket | Planned |
| Admin rulesets + `active_ruleset_id` | Planned |
| `PATCH .../steps/:step` (`project_step_drafts`) | **Removed** from API |

## Project metadata (PostgreSQL)

- `workspace_id`, `title`, `slug` (unique per workspace with `spec_version` + `document_version`)
- `project_type`, `spec_version`, `document_version`
- `current_step`: UX resume pointer only (`info`, `needs`, `paths`, …)
- No `status` / `draft_version` columns on `projects` (removed in migration `0003`)

The OpenAPI **content** is not stored in JSONB.

## Spec storage

New revisions are immutable S3 snapshots under
`projects/{projectId}/snapshots/{contentHash}.yaml`, with revision metadata in
PostgreSQL. Historical revision-zero contracts are read at
`storage/w/{workspaceId}/projects/{projectId}/spec.yaml` in the same bucket.

Created on `POST /v1/projects`:

```yaml
openapi: 3.0.3
info:
  title: <project title>
  version: 1.0.0
paths: {}
```

Replaced entirely by `PUT /v1/projects/:projectId/spec` with body:

```json
{ "content": "<full yaml string>" }
```

Read via `GET /v1/projects/:projectId/spec?format=yaml|json`. Default response (and any client whose `Accept` prefers JSON, including Angular):

```json
{ "format": "yaml", "content": "openapi: 3.0.3\ninfo:\n..." }
```

Send `Accept: text/yaml` (also `application/yaml` / `application/x-yaml`) to get the YAML string as the HTTP body (`Content-Type: text/yaml`). `format=json` always returns the JSON envelope.

## Lint (Spectral)

### Behaviour

1. After `POST /projects` or `PUT /spec`, `ProjectLintSchedulerService` waits **400 ms** (debounce).
2. The worker loads the saved S3 snapshot and the published ruleset bundle. Default Git sources are provisioned in S3 during bootstrap when required. An explicit `APIORA_RULESET_PATH` can seed a self-contained ruleset for tests or offline deployments.
3. Results are stored in **`project_lint_state`** (PostgreSQL).
4. `GET /lint` reads the cache only (fast, no Spectral on the HTTP thread).

### Response

```json
{
  "lintedAt": "2026-05-20T10:00:00.000Z",
  "hasErrors": false,
  "summary": { "error": 0, "warn": 3, "info": 0, "hint": 0 },
  "diagnostics": [
    {
      "severity": "warn",
      "code": "operation-operationId",
      "path": "#/paths/~1payments/get",
      "message": "Operation must have \"operationId\"."
    }
  ]
}
```

- **`hasErrors`**: `true` only if at least one diagnostic has severity `error` (Spectral 0).
- Many style rules (e.g. missing `operationId`) are **`warn`**: check `summary` and `diagnostics`.
- Never linted yet: `lintedAt: null`, empty `diagnostics` (HTTP 200).

### Manual test (Bruno)

See [`../README.md`](../README.md#bruno-full-test-journey): `put-project-spec` → wait ~1s → `get-project-lint`.

Design and scalability notes: [../../../docs/tracking/backend/03-lint-spectral-design.md](../../../docs/tracking/backend/03-lint-spectral-design.md).

## Routes

```text
POST   /v1/projects
POST   /v1/projects/import          # YAML/JSON; omit projectId to create (201), set to replace (200)
GET    /v1/projects
GET    /v1/projects/:projectId
PATCH  /v1/projects/:projectId          # title, currentStep
DELETE /v1/projects/:projectId          # DB + spec file
GET    /v1/projects/:projectId/spec     # format=yaml|json; Accept: text/yaml for raw YAML
PUT    /v1/projects/:projectId/spec     # { content }
GET    /v1/projects/:projectId/lint
```

Planned:

```text
WS     project:{projectId}              # Yjs
```

Removed:

```text
PATCH  /v1/projects/:projectId/steps/:step
```

## Flows

### Create project

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Nest
  participant DB as PostgreSQL
  participant FS as spec.yaml
  participant L as Lint scheduler
  C->>API: POST /projects
  API->>DB: INSERT projects
  API->>FS: write template spec.yaml
  API->>L: schedule lint (async)
  API-->>C: 201
```

### Import OpenAPI

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Nest
  participant DB as PostgreSQL
  participant FS as spec.yaml
  participant L as Lint scheduler
  C->>API: POST /projects/import
  alt create (no projectId)
    API->>DB: INSERT projects
    API->>FS: write imported YAML
    API-->>C: 201
  else replace (projectId set)
    API->>FS: replace spec.yaml
    API->>DB: optional title/slug/specVersion patch
    API-->>C: 200
  end
  API->>L: schedule lint (async)
```

### Edit spec (today: PUT)

```mermaid
sequenceDiagram
  participant C as Client
  participant API as Nest
  participant FS as spec.yaml
  participant L as Lint
  participant PG as project_lint_state
  C->>API: PUT /spec { content }
  API->>FS: overwrite file
  API-->>C: 200
  API->>L: schedule lint
  L->>FS: Spectral
  L->>PG: upsert cache
  C->>API: GET /lint
  API->>PG: read
  API-->>C: diagnostics
```

### Target: collaborative edit (Yjs)

Same file and lint hook after debounced persist; no `PUT` on every keystroke in the studio UI.

## Module map (code)

```text
src/modules/project/          # CRUD, GET/PUT spec, GET lint
src/infrastructure/storage/   # StoragePort, S3 adapters
src/infrastructure/lint/      # SpectralRunnerAdapter
project_lint_state            # Drizzle schema
```

## Related docs

- [07-backend-roadmap.md](./07-backend-roadmap.md)
- [04-data-and-drizzle.md](./04-data-and-drizzle.md) (`project_lint_state`)
- [../../../docs/guides/04-shared-contracts.md](../../../docs/guides/04-shared-contracts.md)
- [@apiora/contracts](../../../packages/contracts/README.md)

## Linter v2: immutable snapshots (phase 2, first batch)

`SpecSnapshotPort` exposes only `put(projectId, yaml)` and `read(reference)`.
`S3SpecSnapshotAdapter` accepts an SDK v3 `S3Client` and an existing bucket;
its caller owns client configuration and lifecycle. No Nest provider or autosave
wiring is enabled yet. Configure the S3-compatible storage endpoint, region, credentials,
path-style addressing as required, bounded SDK retries and request timeouts at
composition time. The integration tests show a complete local configuration.

Keys are `projects/{projectId}/snapshots/{sha256}.yaml`. SHA-256 and size cover
the exact UTF-8 bytes, including comments, BOM and line endings. There is no YAML
parse/serialization. PUT uses `If-None-Match: *`; a 412 triggers verified reuse,
never an unconditional overwrite. Other failures propagate (including 409, which
the save caller can retry). Every successful PUT is followed by a verified GET;
reads always verify size and SHA-256, independently of the S3 ETag. With bucket
versioning, the returned version ID is persisted and used on reads.

Migration `0012_spec_snapshot_references` adds nullable bucket, key, version ID
and byte length to `project_spec_revisions`, reusing `content_hash`. The CHECK
requires a complete reference or no reference. Existing rows remain untouched;
the existing immutable-row trigger also protects these new fields. The backend
remains the sole migration owner. No migration was applied to development data.

### Remaining filesystem dependencies

| Current consumer | Dependency / required change before project activation |
| --- | --- |
| Create/import/save/update project use cases | Mutable `StoragePort.writeText`; route all content producers through the future revision-aware save transaction. |
| Get project spec, list projects | `readText` / `exists`; read the accepted PostgreSQL revision and its verified snapshot. |
| Delete project/workspace | `deletePrefix` on local storage; define snapshot retention separately from deleting a mutable directory. |
| `RunProjectLintUseCase` | Checks local existence then constructs `buildProjectSpecFilePath`; legacy lint must consume/materialize the accepted immutable revision. |
| OAS check and Spectral runner | Local ruleset paths, plus runner file/temp-file APIs; migrating specification storage alone does not remove them. |
| Ruleset get/update/delete, import/sync/bootstrap | `StoragePort` and direct filesystem operations; keep unchanged until bundle migration. |

### Second batch boundaries

Upload and verification must finish **before** opening the PostgreSQL save
transaction. That transaction will compare the expected revision, persist this
exact reference and metadata, create the lint request, and store an idempotent
acknowledgement. A failed upload must never create a job. PostgreSQL cannot check
S3 existence with a foreign key. A successful upload followed by a failed SQL
commit can leave an unreferenced object; retry reuses it, and retention/cleanup
must not delete referenced objects. SQL transactions must not span S3 calls.

Production bucket policy must prevent arbitrary overwrites/deletes of referenced
objects and lifecycle expiry of live snapshots; this adapter protects its own
writes, not administrative S3 clients. Versioning protects exact reads against
replacement but not deletion of the referenced version. Before deployment,
verify conditional PUT semantics against the target object store version; there is
no unsafe HEAD-then-PUT fallback. LocalStack tests validate the S3 protocol
contract locally, not a live deployment. External `$ref` resource capture and
logical document URIs remain for subsequent phase-2 work.

Run from the repository root (Docker required, isolated containers only):

```sh
pnpm --filter @apiora/backend test:integration --runInBand
pnpm --filter @apiora/backend build
pnpm --filter @apiora/backend exec tsc --noEmit -p tsconfig.build.json
```

## Linter v2: revision-aware autosave (phase 2, second batch)

> Historical phase design. Current deployments use S3 for all object storage and
> do not configure a per-project storage switch.

The snapshot adapter is now composed by Nest from `APIORA_S3_*`; the same SDK
client configuration targets SeaweedFS or another S3-compatible store. An empty `APIORA_S3_PROJECT_IDS`
keeps legacy projects unchanged. Select project UUIDs only with a registered, immutable
`APIORA_LINT_RULESET_VERSION_ID` matching the project's selected/default ruleset.
This batch does not register fictitious bundle hashes or implement bundle promotion.

GET adds decimal-string `specRevision` and `etag`, also emitted as HTTP ETag.
PUT requires that exact `If-Match` and a stable UUID `saveRequestId` when enabled
or already migrated. Missing preconditions yield 428; stale revisions 412;
conflicting identities 409. Migration 0013 stores the request identity, hash and
expected revision. The transaction locks the project, replays a prior save before
checking CAS, inserts the revision, updates metadata, and reuses the existing
lint producer transaction. The acknowledgement is recovered from that revision's
job, including after later revisions. Retain those jobs while replay is supported.

S3 verification precedes SQL. Failed uploads create no job; failed commits may
leave an unreferenced snapshot that retries reuse. Reads of migrated projects
never fall back to the filesystem. Title changes and import replacements use the
same commit protocol; migrated imports require preconditions too. New project
creation/import still bootstrap revision 0 on the existing filesystem until the
first immutable save. Ruleset changes for migrated projects are refused until
version selection/promotion is implemented. No development DB was migrated here.

The existing scheduler lints the accepted S3 bytes through `lintContent` and
publishes a legacy result once per revision/generation, under project → state → job
locks. The associated queued legacy job is closed as `superseded`, not `succeeded`:
its immutable bundle was not executed. The state records its generation/job/revision,
`published_engine_id=spectral-legacy-v1`, and a null `published_ruleset_version_id`.
Both writes commit together. A running job, any previous v2 request or v2 publication
prevents legacy publication, including after subsequent saves. Actual durable execution
still belongs to the future linter consumer.
Already-started filesystem lint cannot publish over a migrated project. Previous
diagnostics remain visible. Durable consumption/recovery belongs to the linter
phase. Ruleset files and external-reference resolution remain legacy dependencies;
full immutable resource/bundle loading is not claimed by this batch.

Deploy the updated backend and client with activation disabled, then drain old
writes and enable all API replicas consistently. Reload existing editing sessions
to acquire an ETag before activation. Do not mix legacy writers and activated
writers during the transition. Disabling activation later does not restore
filesystem writes for migrated projects; keep their version configuration and S3
available. Angular assigns the precondition at queue execution time, retries with
the same identity, suspends writes on 412 and retains the draft/unload guard.

File/content parity is checked against all six pinned Business references, before
and after Studio filtering, including positions with identical options. At the Nest
boundary `lintFile` disables position enrichment whereas `lintContent` enables it
by default; callers can align this option without changing Business diagnostics.
Both core APIs currently run Spectral on bytes without a document source URI:
a relative external reference is not anchored to the YAML file directory. Tests
confirm native absolute paths resolve, while `file://` references fail in the
legacy resolver. This is an existing resolution limitation, not a new rules change;
byte parity does not establish a complete immutable document/resource context.
