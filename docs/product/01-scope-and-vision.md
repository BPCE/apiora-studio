# Scope and vision

## Product vision

**Apiora** is an **API Design Studio**: design an **OpenAPI** contract (REST) inside a shared **workspace**, with **live collaborative editing** (Notion-like), **background Spectral lint**, and **YAML/JSON export at any time**.

## Target product areas

| Area | Application module | Role |
|------|-------------------|------|
| Landing | `landing` | Product intro, workspace login |
| Workspace hub | `workspace` | Projects, shared assets, OAS tools |
| Projects | `projects` | List, create, search |
| API journey | `project-editor` | Info, Needs, Paths, Modeling, Security, Endpoints (same contract) |
| Library | `shared-assets` | Reusable models and components (global catalog) |
| OAS tools | `oas-tools` | Diff, validation, YAML edit + preview |
| Rules | `rules` | Spectral rulesets (governance) |
| Assistant | `assistant` | Design assistance (product evolution) |

All views read and update the **same user contract** (`spec.yaml`), not separate data silos.

## Implementation status (frontend modules)

| Module | Status |
|--------|--------|
| `landing` | Shipped |
| `admin` | Shipped (workspace CRUD) |
| `workspace` | Shipped (hub + project shortcuts) |
| `projects` + journey steps | Shipped (REST + `PUT /spec` + lint UI) |
| `shared-assets` | Planned (coming soon on workspace hub) |
| `oas-tools` | Shipped (Diff, Check, Edit) |
| `rules` | Planned |
| `assistant` | UI tab placeholder on journey steps; product logic planned |

## V1 scope

- **Monorepo**: this repository (`@apiora/frontend`, `@apiora/backend`, shared packages).
- **PostgreSQL**: project metadata, workspaces, lint diagnostics cache.
- **Files**: immutable contract revisions in S3, with a current revision pointer in PostgreSQL.
- **Collaboration**: **Yjs + WebSocket** (simultaneous editing without Save).
- **Out of V1**: "contract done" status, remote Git, microservices, fine-grained project permissions.

## Functional principles

| Principle | Detail |
|-----------|--------|
| One workspace = one tenant | Strict isolation of projects and files |
| One REST project = one contract | One committed revision pointer and immutable snapshots |
| No "finished contract" | Export YAML/JSON **anytime** |
| Steps = UI navigation | `current_step` is a resume pointer only |
| Continuous quality | Spectral worker (Problems panel, IDE-style) |
| V1 auth | Admin creates workspace; team shares **workspace login + password** |

## Glossary

| Term | Definition |
|------|------------|
| **Workspace** | Tenant: projects and spec files; V1 = shared-credentials JWT; V2 = named users |
| **Platform admin** | V1 = `.env` account; V2 = `admin_users` table + bootstrap |
| **Project** | REST API in design; PostgreSQL metadata and immutable source snapshots |
| **Live spec** | Working YAML in the tab session. Shared editing is [proposed](../architecture/06-realtime-collaboration.md). |
| **Ruleset** | Global Spectral file; project may reference `active_ruleset_id` |
| **Platform OpenAPI** | Nest HTTP contract (`apps/backend/openapi/`), separate from user specs |

## Screens to technical modules

```mermaid
flowchart LR
  subgraph UI["@apiora/frontend"]
    L[Landing / Auth]
    W[Hub Workspace]
    P[Projects + journey]
    O[OAS tools]
  end
  subgraph API["@apiora/backend"]
    Auth[Auth admin + workspace]
    Proj[ProjectModule]
    Store[StorageModule]
    Collab[Proposed Yjs transport]
    Lint[Lint worker Spectral]
  end
  L --> Auth
  W --> Proj
  P --> Collab
  P --> Proj
  Collab -.-> Proj
  Lint --> Store
  Proj --> Store
```

## Next reading

- [Roadmap](./02-roadmap.md)
- [Features and Flows](./03-features-and-flows.md)
- [Monorepo Overview](../architecture/01-monorepo-overview.md)
