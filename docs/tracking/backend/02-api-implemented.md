# Implemented backend API (code state)

> Last updated: aligned with code in `apps/backend/src/modules/`.  
> **`@apiora/frontend`** calls these routes for the studio journey. **Yjs** is not implemented yet.

---

## Auth and administration

### Admin (`.env` credentials)

| Method | Route | Role |
|--------|-------|------|
| `POST` | `/v1/admin/auth/login` | Single admin login (`ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`) |

Generate a hash: `pnpm admin:hash-password` in `apps/backend/`.

### Workspaces (admin JWT)

| Method | Route | Role |
|--------|-------|------|
| `POST` | `/v1/workspaces` | Create workspace (shared team email + password) |
| `GET` | `/v1/workspaces` | List workspaces |

### Workspace (workspace JWT, `@Workspace()` guard)

| Method | Route | Role |
|--------|-------|------|
| `POST` | `/v1/auth/login` | Team login → JWT (`sub` = `workspaceId`) |

All **project** routes below require: `Authorization: Bearer <token>` (workspace).

---

## Guidelines (global catalog)

Admin publishes markdown guidelines once for the whole platform. Workspaces only read them.

| Method | Route | Role | Effect |
|--------|-------|------|--------|
| `GET` | `/v1/admin/guidelines` | Admin | List all guidelines |
| `POST` | `/v1/admin/guidelines` | Admin | Create `{ title, content }` |
| `PATCH` | `/v1/admin/guidelines/:guidelineId` | Admin | Replace title/content |
| `DELETE` | `/v1/admin/guidelines/:guidelineId` | Admin | Delete |
| `GET` | `/v1/guidelines` | Workspace | Same list for hub + project aside |

Stored in PostgreSQL (`guidelines`). Title max 200, content max 20 000 characters.

---

## Rulesets (admin catalogue)

Admin manages Spectral YAML or JavaScript rulesets imported from Git. Metadata in PostgreSQL (`rulesets`, git columns `repo_url`, `ref`, `entry_path`, `commit_sha`, `synced_at`); on disk the **full cloned tree** lives under `catalog/rulesets-global/{id}/` (Spectral entry at `entry_path`, e.g. `.spectral.yml` or `rulesets/main-ruleset.yaml`). Startup clones `DEFAULT_RULESET_REPO_URL` and seeds three **builtin** presets (Business API, Universal, Main); Business API is the sole `is_platform_default` row. `APIORA_RULESET_PATH` seeds a single builtin instead. **Lint uses `projects.active_ruleset_id`** when set; otherwise Business API.

| Method | Route | Role | Effect |
|--------|-------|------|--------|
| `GET` | `/v1/admin/rulesets` | Admin | List metadata |
| `GET` | `/v1/admin/rulesets/:rulesetId` | Admin | Detail + ruleset `content` |
| `POST` | `/v1/admin/rulesets` | Admin | Import `{ name, description?, repoUrl, ref?, entryPath?, gitToken? }` from Git (entry auto-detected when omitted) |
| `PATCH` | `/v1/admin/rulesets/:rulesetId` | Admin | Update name / description without cloning; re-import only when Git fields are present, with optional `gitToken` |
| `POST` | `/v1/admin/rulesets/:rulesetId/sync` | Admin | Re-clone and refresh catalogue content; accepts `{ gitToken? }` for a private repository |
| `DELETE` | `/v1/admin/rulesets/:rulesetId` | Admin | Delete (platform default → 400; in-use by project → 409) |
| `GET` | `/v1/rulesets` | Workspace | Metadata list (project Linter tab picker) |

`gitToken` is a write-only read token used only for the current clone. It is never persisted or returned by the API, and credentials are redacted from Git errors. Stored repository URLs never contain credentials. Production imports accept HTTPS clone URLs only.

Catalogue replacement is transactional at filesystem level: a clone is validated and copied to a staging directory, the previous catalogue is retained as a backup until PostgreSQL succeeds, and restored on failure. Update, sync, and delete operations are serialized per ruleset in the current single-instance API process; multi-replica deployment will require a distributed lock. Repositories containing symbolic links, more than 10,000 files, or more than 50 MB outside `.git`/`node_modules` are rejected.

Because private/public visibility is not persisted, the edit drawer always exposes an optional read-token field. Enter it before **Sync from Git** or when changing Git source fields for a private repository.

### Example public Git repos (manual smoke tests)

Use these in **Admin → Rulesets → Add ruleset** with the HTTPS clone URL and **Public** selected. The importer first checks common locations, then recursively searches up to four directory levels for a non-empty YAML or JavaScript file whose name contains `spectral` or `ruleset`. Leave **Entry path** empty for the examples below.

| Label | Repository URL | Branch | Notes |
|-------|----------------|--------|--------|
| DigitalOcean | `https://github.com/digitalocean/openapi.git` | `main` | `spectral/` tree; good bundled-layout test |
| Adidas | `https://github.com/adidas/api-guidelines.git` | `master` | Verified example; auto-detects `adidas-spectral.yaml` |
| Baloise (Zalando-style) | `https://github.com/baloise-incubator/spectral-ruleset.git` | `main` | Community Spectral port of Zalando guidelines; may use custom functions |

Example values:

```text
Repository: https://github.com/adidas/api-guidelines.git
Branch:     master
Entry path: <leave empty>
Name:       Adidas API Guidelines
```

**Unsupported source repositories:** [stoplightio/spectral-owasp-ruleset](https://github.com/stoplightio/spectral-owasp-ruleset) only commits `src/ruleset.ts`; its compiled `dist/ruleset.js` is published to npm but is absent from Git. TypeScript source and npm packages are not importable by the Git importer. [zalando/zally](https://github.com/zalando/zally) is a separate Kotlin linter (`.zally.yaml`), not a Spectral ruleset.

**CI / e2e** does not clone GitHub — see `apps/backend/test/README.md` (`createLocalGitRulesetFixture`).

---

## Projects

| Method | Route | Body / query | Effect |
|--------|-------|--------------|--------|
| `POST` | `/v1/projects` | `{ title, projectType?, specVersion? }` | Insert PostgreSQL + write `spec.yaml` (minimal OpenAPI template) |
| `POST` | `/v1/projects/import` | `{ content, title?, projectId? }` | Create (201) or replace (200) from YAML/JSON OpenAPI text; size capped (~12M chars); JSON normalized to YAML |
| `GET` | `/v1/projects` | `page`, `limit` | Paginated list (metadata) |
| `GET` | `/v1/projects/:projectId` | - | Project metadata (no `steps`, no drafts) |
| `PATCH` | `/v1/projects/:projectId` | `{ title?, currentStep?, activeRulesetId? }` | Update PG; if `title` changes → new `slug` + sync `info.title` in `spec.yaml`; if `activeRulesetId` changes → async re-lint (`null` = platform default) |
| `DELETE` | `/v1/projects/:projectId` | - | Delete PG row + spec file |

**Removed from code**: `PATCH /v1/projects/:id/steps/:step` (legacy `project_step_drafts`).

---

## OpenAPI spec (file)

| Method | Route | Body / query | Effect |
|--------|-------|--------------|--------|
| `GET` | `/v1/projects/:projectId/spec` | `format=yaml` (default) or `json` | Read `spec.yaml`; JSON `{ format, content }` by default. `Accept: text/yaml` (or `application/yaml` / `application/x-yaml`) returns a raw YAML body. `format=json` always stays a JSON envelope. Studio `Accept: application/json, text/plain, */*` is unchanged. |
| `PUT` | `/v1/projects/:projectId/spec` | `{ content }` (YAML string) | Replace entire file; parseable YAML validation; **async lint** (~400 ms) |
| `GET` | `/v1/projects/:projectId/lint` | - | Cache of last Spectral run (project ruleset or platform default) |

Common error codes:

- `400`: invalid YAML, empty body, project patch with no fields
- `404`: unknown project or missing spec (`GET` only when file absent)
- `409`: name + spec version + document version already taken in workspace (create, import, rename, or spec save)

---

## Lint (Spectral)

- Triggered after `POST /projects`, `POST /projects/import`, and `PUT /spec` via `ProjectLintScheduler` (400 ms debounce).
- Ruleset: catalogue when `projects.active_ruleset_id` is set, otherwise the seeded platform-default ruleset file (env cache fallback if seed missing).
- Table: `project_lint_state` (`diagnostics` JSONB, `has_errors`, `linted_at`, `ruleset_id` of the run).
- `has_errors`: `true` only if at least one **error** diagnostic (severity 0). Common rules like `operation-operationId` are often **warn**.
- Never linted: `GET /lint` → `lintedAt: null`, `diagnostics: []`.

---

## Not exposed yet

| Target doc route | Status |
|------------------|--------|
| Yjs WebSocket `project:{projectId}` | Not implemented |
| Global shared components CRUD | Not implemented |
| Scheduled Git ruleset sync (cron) | Not implemented (manual `POST .../sync` only) |

---

## `spec.yaml` file

**Path:**

```text
apps/backend/.storage/w/{workspaceId}/projects/{projectId}/spec.yaml
```

**On create** (`POST /projects`):

```yaml
openapi: 3.0.3
info:
  title: <project title>
  version: 1.0.0
paths: {}
```

**After `PUT /spec`**: file reflects exactly the `content` body sent (e.g. paths `/payments`, etc.).

**After `PATCH` with new `title`**: `projects.title` + `slug` in DB; `info.title` in YAML updated if file exists.

---

## Tests and quality

| Command | Scope |
|---------|--------|
| `pnpm test:back` | Unit (use cases, adapters) |
| `pnpm test:back:e2e` | API + Postgres (Testcontainers) |
| `pnpm lint:back` | ESLint |
| `pnpm openapi:generate` (in `apps/backend`) | `openapi/openapi.yaml` + `.json` |

E2E project: `apps/backend/test/e2e/project/*.e2e.spec.ts`, rulesets: `apps/backend/test/e2e/ruleset/rulesets.e2e.spec.ts` (Git import via local fixture, sync, auto-detect entry, delete guard when in use).

---

## Bruno (current collection)

| Folder | Files |
|--------|-------|
| `admin/` | `login`, `login-invalid-password` |
| `workspace/` | `create-workspace`, `list-workspaces` |
| `guidelines/` | `create-guideline`, `list-guidelines-admin`, `update-guideline`, `list-guidelines-workspace`, `delete-guideline` |
| `rulesets/` | `list-rulesets-admin`, `create-ruleset`, `get-ruleset-admin`, `update-ruleset`, `sync-ruleset`, `list-rulesets-workspace`, `delete-ruleset` |
| `auth/` | `login`, `login-invalid-password` |
| `project/` | `create-project`, `list-projects`, `get-project`, `get-project-spec`, `get-project-spec-raw`, `put-project-spec`, `get-project-lint`, `update-project`, `delete-project` |

---

## Frontend integration (current)

| Studio need | Implementation today | Product target |
|-------------|----------------------|----------------|
| Open a project | `GET /projects/:id` + `GET /spec` into `ProjectSpecSessionService` | Same (initial load) |
| Journey step forms | Immediate `applyFormExport` into the session; `@apiora/studio-spec` parse/build | Same model via Y.Doc |
| YAML code tab | Ace + `applyCodeEditorYaml` / `resolveEditorYaml`; `checkOpenApiForEditor` | Same |
| Swagger preview | `resolveSwaggerDoc` from the session (`doc`) | Same Y.Doc |
| Save edits | Debounced serial **`PUT /spec`** of locked export + studio extensions | **Yjs**: server persists `spec.yaml`, no Save |
| Lint panel | `GET /lint` + poll after save; field navigation in UI | + `spec.lint.completed` WebSocket event |
| Rename project | `PATCH` (`title`) | Same |
| Resume UI step | `PATCH` (`currentStep`) | Same (UX pointer only) |

Swagger UI **does not** call the API: it renders the in-memory session document. `PUT /spec` persists that document to disk (interim until Yjs). See [Studio spec session](../../architecture/11-studio-spec-session.md).

---

## Environment variables (backend)

See `apps/backend/.env.example` and `apps/backend/.env.secrets.example`:

- `DATABASE_URL` and the S3 connection settings in `.env` and `.env.secrets`
- `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH` in `.env.secrets`
