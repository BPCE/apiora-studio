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

## Spec file (disk)

Path:

```text
{APIORA_STORAGE_ROOT}/w/{workspaceId}/projects/{projectId}/spec.yaml
```

Default root: `apps/backend/.storage/` (see `APIORA_STORAGE_ROOT` in `.env`).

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
2. `RunProjectLintUseCase` runs Spectral with the project’s `activeRulesetId`, or the **Business API** builtin when null (seeded from the `DEFAULT_RULESET_REPO_URL` clone: Business API, Universal, Main). Env fallback uses `$APIORA_STORAGE_ROOT/rulesets-cache/apiora-default-ruleset.yaml` if no catalogue row exists. Override via `APIORA_RULESET_PATH` (single builtin).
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
src/infrastructure/storage/   # StoragePort, LocalFsStorageAdapter
src/infrastructure/lint/      # SpectralRunnerAdapter
project_lint_state            # Drizzle schema
```

## Related docs

- [07-backend-roadmap.md](./07-backend-roadmap.md)
- [04-data-and-drizzle.md](./04-data-and-drizzle.md) (`project_lint_state`)
- [../../../docs/guides/04-shared-contracts.md](../../../docs/guides/04-shared-contracts.md)
- [@apiora/contracts](../../../packages/contracts/README.md)
