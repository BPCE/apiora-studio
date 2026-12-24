<!-- markdownlint-disable MD060 -->

# Features and flows

## Index

- V1 functional map.
- Workspace and project journeys.
- REST and WebSocket API.
- Lint, import, export.

## V1 functional map

| Screen | Feature | Backend |
|--------|---------|---------|
| Landing | Workspace login | `POST /auth/workspace/login` |
| Hub | Module navigation | `GET /workspaces/current` |
| Projects | List, create | `GET/POST /projects` |
| Steps + OAS Edit | **Live** edit of the same contract | `GET /spec` + in-memory session; **target** Yjs WebSocket |
| Export | Download YAML/JSON | `GET /projects/:id/spec?format=` |
| OAS Check | Problems panel | `GET /projects/:id/lint` |
| Rules | Global rulesets | Admin CRUD + catalog |
| Shared | Global components | Admin CRUD + catalog |

## Workspace journey

```mermaid
sequenceDiagram
  participant Admin
  participant Team
  participant API as NestJS
  Admin->>API: POST /admin/workspaces
  Note over Admin,Team: share login + password
  Team->>API: POST /auth/workspace/login
  API-->>Team: workspace JWT
```

## Project journey

1. `POST /projects` → PG row + minimal **`spec.yaml`**.
2. Open project → `GET /spec` (initial load) into the [studio spec session](../architecture/11-studio-spec-session.md). **Target:** also open a Yjs WebSocket.
3. Edit on any step (Info … Endpoints) or code editor: **same in-memory document**, live Form / Ace / Swagger. The tab schedules conditional `PUT /spec` saves. **Target:** same Yjs document across clients.
4. Download **anytime** (even if only the title is set).
5. Background lint → Problems panel updated.

**No Save button.** No "contract completed" status.

Steps are **screens** that read/write the session document (form binding or Ace). **Target:** the same YAML sections via a Yjs doc.

```mermaid
flowchart LR
  I[Info] --> N[Needs] --> P[Paths] --> M[Modeling] --> S[Security] --> E[Endpoints]
```

`current_step` = UX resume pointer only (optional `PATCH /projects/:id`).

## Collaboration (Notion-like)

**Target** (not shipped). Single-tab Form / Ace / Swagger already share one session document. Multi-client live sync is Yjs. See [Studio spec session](../architecture/11-studio-spec-session.md) and [Realtime collaboration](../architecture/06-realtime-collaboration.md).

```mermaid
sequenceDiagram
  participant A as User A
  participant B as User B
  participant WS as Yjs WebSocket
  participant API as Nest
  participant F as Revision service
  A->>WS: typing
  WS->>B: live update
  WS->>API: debounce persist
  API->>F: conditional save
  F-->>API: committed revision and generation
  API-->>WS: spec.persisted
  API-->>WS: later publication hint
```

Two people, **same workspace credentials**: no named identity in V1.

## Spectral lint (background)

1. Admin imports global rulesets (catalog files).
2. Project may have `active_ruleset_id`.
3. The durable queue schedules committed revisions and ruleset changes. Piscina runs Spectral.
4. Results in DB → `GET /projects/:id/lint`.
5. UI: Errors tab if `has_errors`, else Swagger preview.

No mandatory synchronous `POST /lint` on every user click.

## REST API (prefix `/v1`)

### Auth (V1)

- `POST /v1/admin/auth/login` (single admin, `.env` credentials)
- `POST /v1/auth/login` (workspace: email + **shared** team password)

**V2 (target)**: `GET/POST /admin/onboarding/*`, user login, `workspace_memberships`. See [Roadmap](./02-roadmap.md).

### Admin

- CRUD workspaces, admins
- CRUD global rulesets / components

### Workspace

- `GET /workspaces/current`

### Projects

- `GET /projects`
- `POST /projects` (creates + `spec.yaml`)
- `GET /projects/:projectId` (metadata, `current_step`, not full YAML in list)
- `PATCH /projects/:projectId` (title, `current_step`, `active_ruleset_id`)
- `DELETE /projects/:projectId` (per policy)

### Spec (export / initial load)

- `GET /projects/:projectId/spec?format=yaml|json`

### Spec (conditional full replacement)

- `PUT /projects/:projectId/spec` with the current `If-Match` ETag and body `{ "content": "<full yaml>", "saveRequestId": "<uuid>" }` for revisioned saves.
- Stores an immutable snapshot and commits revision and lint request transactionally.
- Used by Bruno and tooling; the studio target uses Yjs, not PUT per keystroke

**Testing lint (Bruno)**: `put-project-spec` (spec without `operationId`) → wait ~1 s → `get-project-lint`. Style rules (`operation-operationId`) are usually **warn**: check `summary.warn` and `diagnostics[]`; `hasErrors` is true only for **error** severity.

See [Backend docs](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/README.md).

### Import

- `POST /projects/import` → validate → upload immutable snapshot → commit project and initial revision together

### Lint

- `GET /projects/:projectId/lint`

### Removed / deprecated

- `PATCH /projects/:id/steps/:step` with `project_step_drafts` (**removed from API**)
- `PUT /spec` + `baseRevisionId` + 409 as main flow (not retained)
- `GET /projects/:id/revisions`

### WebSocket (proposed)

Authenticate the workspace before sync. Authorize the project and bind a room epoch server-side. Distinguish peer sync, persisted revision and later publication.

## OpenAPI import

- Validate YAML/JSON format.
- Create project or replace existing `spec.yaml`.
- Proposed collaboration behavior after replacement — reload clean sessions and preserve dirty drafts for explicit reconciliation.

## OAS Diff (target)

- Compare two snapshots: temp file export, or V2 history.
- V1 option: compare body content or two named exports.

## Suggested KPIs

- Time from project creation to first export.
- Share of projects with lint without blocking errors.
- Concurrent collaborative sessions per project.
