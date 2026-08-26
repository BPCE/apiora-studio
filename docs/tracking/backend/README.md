# Backend API (V1) tracking

Checklist and **actual code state** (not only target docs).
The studio frontend is **wired to the REST API** (projects, spec, lint). Flows are also validated via **Bruno** + e2e tests. **Yjs** collaboration is not implemented yet.

| #   | File                                                                 | Role                                            |
| --- | -------------------------------------------------------------------- | ----------------------------------------------- |
| 1   | [V1 Roadmap](./01-v1-roadmap.md)                                     | Checkbox roadmap by phase                       |
| 2   | [API Implemented](./02-api-implemented.md)                           | Detailed route and storage inventory            |
| 3   | [Lint Spectral Design](./03-lint-spectral-design.md)                 | Lint worker design (scheduler, PG, scalability) |
| 1   | [V1 Roadmap](./v1-roadmap)                                           | Checkbox roadmap by phase                       |
| 2   | [API Implemented](./api-implemented)                                 | Detailed route and storage inventory            |
| 3   | [Lint Spectral Design](./03-lint-spectral-design.md)                 | Lint worker design (scheduler, PG, scalability) |
| 4   | [ADR 04: Lint, rulesets, consensus](./04-lint-ruleset-consensus-adr) | **Proposed** target architecture (PO review)    |

## Quick status (May 2026)

| Phase                                              | Status                                |
| -------------------------------------------------- | ------------------------------------- |
| Admin + workspaces + JWT auth                      | **Done**                              |
| Projects (metadata CRUD)                           | **Done**                              |
| File spec (`GET` / `PUT`)                          | **Done**                              |
| Spectral lint + `GET /lint`                        | **Done** (async after `PUT` / create) |
| Frontend studio (journey + `PUT /spec` + lint UI)  | **Done**                              |
| OpenAPI import                                     | **Done**                              |
| Yjs / WebSocket collaboration                      | To do                                 |
| DB cleanup (`project_step_drafts`, legacy columns) | Done (`0003`)                         |

## Recommended Bruno journey

1. `admin/login` → `adminToken`
2. `workspace/create-workspace` → team credentials
3. `auth/login` → `token` (workspace JWT)
4. `project/create-project` → `projectId` + initial `spec.yaml` on disk
5. `project/import-project` → create from YAML/JSON (or `import-project-replace` with `projectId`)
6. `project/get-project-spec` → read YAML
7. `project/put-project-spec` → replace full contract (async lint ~400 ms)
8. `project/get-project-lint` → cached Spectral diagnostics
9. `project/update-project` → rename (`title`) or `currentStep` (sync `info.title` when title changes)
10. `project/list-projects` / `project/get-project` / `project/delete-project`

Collection: `apps/backend/bruno/`. Environment: `apps/backend/bruno/environments/local.bru`.

## Spec storage

```text
{APIORA_STORAGE_ROOT}/w/{workspaceId}/projects/{projectId}/spec.yaml
```

Default locally: `apps/backend/.storage/` (content **not versioned**, only `.gitkeep` tracked).

## Related documentation

- Implementation: [projects and spec](../../../apps/backend/docs/08-projects-and-spec.md)
- Shared contracts: [Shared Contracts](../../guides/04-shared-contracts.md), [@apiora/contracts](../../../packages/contracts/README.md)
- Generated OpenAPI: `apps/backend/openapi/openapi.yaml` (`pnpm openapi:generate`)
