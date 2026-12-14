<!-- markdownlint-disable MD060 -->

# Backend stack and modules

## Stack

| Layer | Technology |
|-------|------------|
| Frontend | Angular; HTTP today, WebSocket (Yjs) planned |
| Backend | NestJS monolith: `Auth`, `AdminAuth`, `Workspace`, `Project`, `Storage`, `Lint` (`Collaboration` planned) |
| Database | PostgreSQL (metadata, lint cache) |
| Files | S3 via storage adapters |
| Realtime | **Yjs** + WebSocket (planned); Redis pub/sub if N instances |
| Lint | Spectral CLI on file paths |

## NestJS modules (current)

```mermaid
flowchart TB
  subgraph HTTP
    Auth[AuthModule]
    AdminAuth[AdminAuthModule]
    WSvc[WorkspaceModule]
    Project[ProjectModule]
  end
  subgraph Infra
    LintInfra[LintModule infrastructure]
    Storage[StorageModule]
    DB[Drizzle / PostgreSQL]
  end
  Project --> Storage
  Project --> DB
  Project --> LintInfra
  LintInfra --> Storage
```

**Planned (not in repo yet):** `CollaborationModule` (Yjs + WebSocket gateway).

## NestJS modules (target)

```mermaid
flowchart TB
  subgraph HTTP
    Auth[AuthModule]
    AdminAuth[AdminAuthModule]
    WSvc[WorkspaceModule]
    Project[ProjectModule]
    LintMod[LintModule]
  end
  subgraph Realtime
    Collab[CollaborationModule]
    Yjs[Yjs / Hocuspocus]
  end
  subgraph Infra
    Storage[StorageModule]
    DB[Drizzle / PostgreSQL]
  end
  Project --> Storage
  Project --> DB
  Collab --> Yjs
  Collab --> Storage
  LintMod --> Storage
  LintMod --> DB
  Collab --> WS[WsGateway]
```

## Source of truth for user contracts

| Data | Location |
|------|----------|
| Title, slug, `current_step`, active ruleset | `projects` (PostgreSQL) |
| **OpenAPI content** | `{root}/w/{workspaceId}/projects/{projectId}/spec.yaml` |
| Spectral diagnostics | `project_lint_state` or equivalent (PostgreSQL) |

**Apiora platform OpenAPI** (`apps/backend/openapi/`, `swagger.ts`): HTTP contract for the Nest API, **not** end-user project specs.

## Editing flow

**Today (shipped):** clients load `GET /spec` into an in-memory [spec session](./11-studio-spec-session.md). The Angular studio writes that session immediately (form and Ace); Swagger reads it. Disk persist is a debounced **`PUT /spec`** (serial queue). Bruno and other tools still PUT the full YAML. Lint runs async; clients poll **`GET /lint`**.

**Target (Notion-like):**

```mermaid
sequenceDiagram
  participant A as Client A
  participant B as Client B
  participant WS as WebSocket Yjs
  participant API as NestJS
  participant FS as spec.yaml
  participant L as Lint worker
  A->>WS: Yjs ops
  WS->>B: Yjs ops (live)
  WS->>API: debounce persist
  API->>FS: write spec.yaml
  API-->>WS: spec.persisted
  API->>L: enqueue lint
  L->>FS: spectral lint
  L-->>WS: spec.lint.completed
```

## Deployment topology

```mermaid
flowchart TB
  U[Browsers]
  LB[Load balancer TLS]
  U --> LB
  LB --> N1[Nest 1]
  LB --> N2[Nest 2]
  N1 --> PG[(PostgreSQL)]
  N2 --> PG
  N1 --> VOL[(Shared volume spec.yaml)]
  N2 --> VOL
  N1 --> RD[(Optional Redis pub/sub)]
  N2 --> RD
```

A **ReadWriteMany** volume (NFS, CSI) is required if several pods write the same `spec.yaml`.

- No `PUT` + `baseRevisionId` + **409** on normal editing once Yjs is live.
- `GET /projects/:id/spec` for initial load and **download anytime**.
- Until Yjs ships, **`PUT /spec`** remains the supported save path (frontend + Bruno).

## Angular frontend

### Shipped today

- **Core:** JWT, admin / workspace guards, `ProjectsService`
- **Features:** `landing`, `admin`, `workspace`, `projects` (list + create), journey steps (Info, Needs, Paths, Modeling, Security, Endpoints)
- **Editing:** form + Ace tabs; session document as SoT (`ProjectSpecSessionService`); `@apiora/studio-spec` for parse/build; debounced serial `PUT /spec`
- **Lint:** `GET /lint` + Problems panel; click diagnostic to focus form field

### Planned

- **Modules:** `oas-tools`, `rules`, `shared-assets` (workspace hub shows coming soon)
- **Collaboration:** `YjsService`, Monaco binding (`y-monaco`), WS on project open
- **Lint:** subscribe to `spec.lint.completed` instead of polling only

## Communication channels

| Channel | Usage today | Planned |
|---------|-------------|---------|
| REST | Project CRUD, `GET`/`PUT /spec`, admin, lint read | Import OpenAPI |
| WebSocket | Not implemented | Yjs sync, `spec.persisted`, `spec.lint.completed` |
| Files | Read/write `spec.yaml`, catalog rulesets | Same |

## Cross-cutting security

- Passwords: bcrypt / Argon2.
- Separate JWT for admin vs workspace.
- WS room: verify `project.workspace_id === jwt.workspace_id` before join.

Implementation detail: [hexagonal architecture](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/01-hexagonal-architecture.md).
