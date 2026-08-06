# Backend Roadmap

## Product direction

Apiora backend supports an **API Design Studio**:

1. admin creates workspaces and shares credentials with teams;
2. teams log in with **shared workspace** credentials;
3. teams create **REST projects** with an immediate **OpenAPI file**;
4. teams edit contracts (today: `PUT /spec`; target: **Yjs** live editing);
5. **Spectral lint** runs in the background; UI reads `GET /lint`;
6. teams **download YAML/JSON anytime** via `GET /spec`;
7. later: global rulesets, shared components, OAS diff.

**Platform OpenAPI** (`openapi/`, `pnpm openapi:generate`) documents the **Nest HTTP API**. It is not user project specs.

## Architecture (validated)

- One **`spec.yaml` per project** on disk (`StoragePort`, `APIORA_STORAGE_ROOT`).
- PostgreSQL: project **metadata** + **`project_lint_state`** (lint cache).
- **`GET` / `PUT` spec** for read/replace (Bruno, tooling, interim front).
- **Yjs + WebSocket** for collaborative editing (planned).
- No contract « published » gate on export.

## Current implementation

**Done:**

- config, PostgreSQL, Drizzle (incl. `project_lint_state`);
- admin login, workspace JWT, workspace CRUD;
- projects: create, list, get, patch, delete;
- `spec.yaml` on create; `GET` / `PUT` spec;
- Spectral lint scheduler + `GET /lint`;
- unit and e2e tests, Bruno collection;
- step drafts **removed** from HTTP API.

**Not done yet:**

- `CollaborationModule` (Yjs);
- `POST /projects/import`;
- admin rulesets catalogue + `active_ruleset_id` on projects;
- ~~drop legacy `project_step_drafts`~~ (done in `0003`);
- WebSocket event `spec.lint.completed`.

## Delivery order (remaining)

```mermaid
flowchart TD
  A[Storage + spec + lint - done]
  B[Import OpenAPI]
  C[Collaboration Yjs + persist]
  D[Rulesets + shared catalogues]
  E[OAS diff + hardening]

  A --> B
  A --> C
  C --> D
  D --> E
```

See [../../../docs/tracking/backend/01-v1-roadmap.md](../../../docs/tracking/backend/01-v1-roadmap.md) for checkbox tracking.

## How to verify locally

Full Bruno path: [../README.md](../README.md#bruno-full-test-journey).

Short path: admin → workspace → auth → create project → check `.storage/.../spec.yaml` → put spec → `get-project-lint`.
