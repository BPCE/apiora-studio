# Backend V1 roadmap (checkboxes)

> API testable via **Bruno** + e2e tests. **`@apiora/frontend`** is wired to project REST routes (`GET`/`PUT` spec, `GET` lint). **Yjs** is not implemented yet.

**Detailed code state**: [API Implemented](./02-api-implemented.md)

---

## Summary: already shipped in API

- Admin login + workspace create / list
- Workspace login (JWT)
- Project CRUD (metadata) + **`spec.yaml` file** (create, get, put, delete)
- `PATCH` project (`title`, `currentStep`) + sync `info.title` in YAML
- Async Spectral lint + `GET /projects/:id/lint` (`project_lint_state` cache)
- Local `.storage/`, unit + e2e tests, Bruno collection up to date
- **Frontend:** landing, admin, workspace, project journey, debounced `PUT /spec`, lint panel

**Next major block**: Yjs collaboration (section 5).

---

## 0. Foundations

- [x] Admin auth (`.env` + `POST /v1/admin/auth/login`)
- [x] Workspace auth (`POST /v1/auth/login`, JWT, workspace guard on `/projects`)
- [x] Admin workspace CRUD (`POST` / `GET /v1/workspaces`)
- [x] `StoragePort` + `LocalFsStorageAdapter` (`APIORA_STORAGE_ROOT`, `.storage/` folder)
- [x] `.storage/` gitignored (content), `.gitkeep` versioned
- [x] V1-aligned docs (file spec, no step drafts HTTP)

---

## 1. Projects and spec (read + metadata)

- [x] `POST /v1/projects`: PostgreSQL row + initial `spec.yaml`
- [x] `GET /v1/projects` (paginated list)
- [x] `GET /v1/projects/:projectId` (metadata only)
- [x] `GET /v1/projects/:projectId/spec?format=yaml|json`
- [x] `DELETE /v1/projects/:projectId`: DB + spec file
- [x] Remove `PATCH .../steps/:step` API and step drafts business code
- [x] `PATCH /v1/projects/:projectId`: `title`, `currentStep`
- [x] Sync `info.title` in `spec.yaml` when project title changes
- [x] Unit + e2e tests
- [x] Bruno: `create-project`, `list-projects`, `get-project`, `get-project-spec`, `update-project`, `delete-project`
- [x] Generated OpenAPI (`pnpm openapi:generate`)

---

## 2. Contract editing (Bruno bridge, before or parallel to Yjs)

- [x] `PUT /v1/projects/:projectId/spec`: body `{ content }` (YAML string)
- [x] Parseable YAML validation (400 if invalid)
- [x] Project + workspace check (404)
- [x] Unit + e2e tests
- [x] Bruno: `put-project-spec.bru`
- [x] Docs / OpenAPI up to date ([projects and spec](https://github.com/BPCE/apiora-studio/blob/main/apps/backend/docs/08-projects-and-spec.md), [shared contracts](../../guides/04-shared-contracts.md))

**Note:** target studio flow = Yjs (section 5). `PUT` = Bruno bridge, scripts, or interim front (debounce).

---

## 3. Spectral lint

> Detailed spec: [Lint Spectral Design](./03-lint-spectral-design.md)

- [x] Cache table `project_lint_state` + Drizzle migration (`0002_chunky_runaways.sql`)
- [x] Async lint worker after `spec.yaml` write (`ProjectLintScheduler`, 400 ms debounce)
- [x] Hook after `PUT /spec` and after `POST /projects` (create)
- [x] `GET /v1/projects/:projectId/lint` (PG cache, empty state if never linted)
- [x] Default OAS Spectral ruleset (`@stoplight/spectral-core` + `spectral-rulesets`)
- [x] Unit + e2e tests + Bruno `get-project-lint.bru`
- [ ] App events: `spec.lint.completed` (WS later)
- [x] Admin global rulesets catalogue (Git import + sync + disk tree + platform default seed)
- [x] `projects.active_ruleset_id` + lint worker selection (null → platform default)
- [x] Workspace Linter tab ruleset picker (`PATCH activeRulesetId`)
- [x] Delete ruleset blocked when still selected by projects (409)

---

## 4. Import

- [x] `POST /v1/projects/import`: upload YAML/JSON (create or replace spec)
- [x] Format validation + size limits
- [x] E2e tests + Bruno

---

## 5. Realtime collaboration (product target)

- [ ] `CollaborationModule`: WebSocket + room `project:{projectId}`
- [ ] Workspace JWT auth on handshake
- [ ] Yjs: editor sync, no Save button in product
- [ ] Debounced persist to `spec.yaml` (2 to 5 s idle)
- [ ] `spec.persisted` event
- [ ] Wire lint worker after persist
- [ ] Multi-instance (Redis / pub-sub) if multi-pod deployment documented
- [ ] Tests (unit + e2e WS if feasible)

**After delivery:** decide if `PUT /spec` remains (admin/tooling) or is deprecated.

---

## 6. Cleanup and API comfort

- [x] SQL migration `0003`: drop `project_step_drafts`, legacy `projects` columns, `project_status` enum
- [x] Storage `exists()`: `stat` instead of double `readFile` on `GET /spec`
- [x] `PATCH`: `activeRulesetId` (null = platform default; triggers re-lint)
- [x] Optional: `GET /spec` with `Accept: text/yaml` (raw body, tooling comfort)
- [x] Clean obsolete Bruno variables (`*DraftVersion` in `local.bru`)

---

## 7. Out of V1 scope (reminder)

- [x] Studio frontend wired to REST API (`ProjectsService`: list, CRUD, spec, lint)
- [ ] Yjs / WebSocket collaboration (replaces debounced `PUT` as primary save path)
- [ ] V2 auth: users, `workspace_memberships`, admin onboarding
- [ ] V3 per-project permissions (read / edit)
- [ ] Git, immutable revisions, "published contract" status

---

## Quick history

| Date | Delivery |
|------|----------|
| 2026-05-20 | File spec, `GET /spec`, step drafts HTTP removed, `.storage` |
| 2026-05-20 | `PATCH /projects/:id` + `info.title` sync |
| 2026-05-20 | `PUT /projects/:id/spec` (YAML replace) |
| 2026-05-20 | Tracking docs: `02-api-implemented.md`, Bruno journey, admin/workspace/projects inventory |
| 2026-05-20 | Spectral lint: `project_lint_state`, scheduler, `GET /lint` |
| 2026-06-18 | Frontend studio wired to REST API (journey steps, `PUT /spec`, lint UI) |
| 2026-08-25 | `exists()` via `stat`; `GET /spec` raw YAML via `Accept`; Bruno `*DraftVersion` gone |
| 2026-08-26 | Guidelines CRUD API + PostgreSQL; studio catalog leaves localStorage |
