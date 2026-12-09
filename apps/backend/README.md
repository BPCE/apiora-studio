# Apiora Backend

NestJS 11 backend for the Apiora product: admin and workspace auth, REST projects, **file-backed OpenAPI specs**, and **background Spectral lint**.

Hexagonal architecture: controllers orchestrate, the domain owns business rules, SPI adapters talk to PostgreSQL and the filesystem.

Product docs (studio, V1/V2): [`../../docs/product/README.md`](../../docs/product/README.md).  
Backend task tracking: [`../../docs/tracking/backend/README.md`](../../docs/tracking/backend/README.md).  
Monorepo docs: [`../../docs/README.md`](../../docs/README.md).

## What is implemented today

| Area | Status |
|------|--------|
| Admin login (`.env` + bcrypt) | Done |
| Workspace CRUD (admin) + workspace JWT login | Done |
| Projects: create, list, get, patch metadata, delete | Done |
| OpenAPI spec on disk (`spec.yaml`) + `GET` / `PUT` spec | Done |
| Spectral lint (async) + `GET /projects/:id/lint` | Done |
| Yjs / WebSocket collaboration | Not yet |
| Import OpenAPI upload | Done |
| Global rulesets catalogue (admin) | Not yet |

Details: [`docs/08-projects-and-spec.md`](./docs/08-projects-and-spec.md).

## Quick start

Install from the repository root **[README](../../README.md)**. Solo API: `pnpm dev:back` → http://localhost:3000/v1.

### Environment essentials

| Variable | Role |
|----------|------|
| `DATABASE_URL` / `POSTGRES_PASSWORD` | Matching PostgreSQL connection credentials for host-based development |
| `JWT_SECRET` | Workspace tokens (min. 32 chars, in `.env.secrets`) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` | Single admin in `.env.secrets` (`pnpm admin:hash-password`) |
| `APIORA_STORAGE_BACKEND` | Mutable source/legacy storage: `filesystem` (default) or `s3`; use `s3` without a PVC |
| `APIORA_STORAGE_ROOT` | Filesystem-mode storage root (default `./.storage`); unused in S3 mode |
| `DEFAULT_RULESET_REPO_URL` / `DEFAULT_RULESET_REF` | Git clone used to seed Business API / Universal / Main builtins |
| `GIT_SSL_NO_VERIFY` | Optional last resort if the Git host uses a corporate/self-signed cert. **Affects only `git` (libcurl), not Node.js HTTPS.** Prefer mounting the CA — see [INSTALL.md](../../INSTALL.md#corporate-git-tls-ruleset-clone) |

Secrets live in `.env.secrets`. Generate the admin hash from the root [README](../../README.md).

### Storage and PVC-free deployments

Current project revisions use immutable S3 snapshots and PostgreSQL metadata.
Published ruleset versions keep their existing immutable S3 bundles. Documentary
Guidelines remain in PostgreSQL.

`APIORA_STORAGE_BACKEND=s3` also places default Git source trees, custom imported
sources and legacy mutable files in the existing S3-compatible bucket. Git clones
and source materializations use temporary directories, which are cleaned after
bootstrap or the operation. Neither the API nor the worker needs a persistent
application data volume in this mode.

The default `filesystem` mode retains `APIORA_STORAGE_ROOT` for local development
and existing installations. Its legacy project key is
`w/{workspaceId}/projects/{projectId}/spec.yaml`.

For Docker Compose, add `-f compose.s3.yaml` after `-f compose.yaml` to remove the
backend application data mount. Existing data volumes are retained. Before
switching an existing installation, inventory and back up its local data; custom
sources and legacy contracts must not be discarded. See
[the storage engineering report](../../docs/validation/guidelines-s3-storage.md)
for the inventory command, opt-in nondefault copy, OpenShift rollout, Scality
validation and rollback procedure.

To inspect a spec: open that path in the IDE, or call `GET /v1/projects/:projectId/spec?format=yaml` (JSON `{ format, content }`). For a raw YAML body, send `Accept: text/yaml` (Bruno: `get-project-spec-raw`).

## Bruno: full test journey

Collection: [`bruno/`](./bruno/). Environment: [`bruno/environments/local.bru`](./bruno/environments/local.bru) (`baseUrl`, tokens, `projectId`).

After the monorepo move, **re-open** the collection in Bruno Desktop (path changed). See [`bruno/README.md`](./bruno/README.md) or [`../../docs/guides/06-bruno.md`](../../docs/guides/06-bruno.md).

**Start the API** from monorepo root (`pnpm dev:back`) or here (`pnpm start:dev`). **DB:** run `pnpm db:setup` from the monorepo root.

### 1. Auth and workspace

| Step | Request | Result |
|------|---------|--------|
| 1 | `admin/login` | Sets `adminToken` |
| 2 | `workspace/create-workspace` | Team email + password (note them) |
| 3 | `auth/login` | Sets `token` (JWT workspace) |

### 2. Project lifecycle

| Step | Request | Result |
|------|---------|--------|
| 4 | `project/create-project` | DB row + initial `spec.yaml` on disk; sets `projectId` |
| 5 | `project/get-project` | Metadata (`title`, `slug`, `currentStep`, …) |
| 6 | `project/get-project-spec` | `{ format, content }` with YAML string (multiline in JSON) |
| 6b | `project/get-project-spec-raw` | Optional: same spec as raw YAML (`Accept: text/yaml`) |
| 7 | `project/list-projects` | Paginated list |

### 3. Edit spec and lint

| Step | Request | Result |
|------|---------|--------|
| 8 | `project/put-project-spec` | Replaces entire `spec.yaml` (body `{ "content": "..." }`) |
| 9 | Wait **~1 second** | Background lint (debounce 400 ms + Spectral run) |
| 10 | `project/get-project-lint` | Cached diagnostics |

**Lint example:** use a spec with `paths` but without `operationId` on an operation (see `put-project-spec` body in Bruno). You should see **warnings**, for example:

- `operation-operationId`
- `operation-tags`
- `operation-description`

**Reading the lint response:**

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

- `hasErrors` is `true` only when at least one diagnostic has severity **`error`** (Spectral level 0).
- Rules like `operation-operationId` are usually **`warn`**: use `summary.warn` and `diagnostics[]`, not only `hasErrors`.
- Before the first lint finishes: `lintedAt` is `null`, `diagnostics` is `[]`.

### 4. Metadata and cleanup

| Step | Request | Result |
|------|---------|--------|
| 11 | `project/update-project` | `title` / `currentStep`; renaming updates `info.title` in `spec.yaml` |
| 12 | `project/delete-project` | Removes DB row and spec file |

### Bruno tips

- Run folders top to bottom on a fresh workspace.
- `projectId` is stored in the environment after `create-project`.
- In the JSON preview, `content` may look like one line; the string still contains `\n`. Use **Raw** or copy into a YAML viewer.
- After `put-project-spec`, re-run `get-project-spec` to confirm the file on disk matches.

## API overview (workspace JWT)

```text
POST   /v1/projects
GET    /v1/projects
GET    /v1/projects/:projectId
PATCH  /v1/projects/:projectId
DELETE /v1/projects/:projectId
GET    /v1/projects/:projectId/spec?format=yaml|json   # Accept: text/yaml → raw YAML body
PUT    /v1/projects/:projectId/spec
GET    /v1/projects/:projectId/lint
```

Admin: `POST /v1/admin/auth/login`, `POST/GET /v1/workspaces`.  
Workspace: `POST /v1/auth/login`.

Generated contract: [`openapi/openapi.yaml`](./openapi/openapi.yaml) (`pnpm openapi:generate`).

## Useful commands

From monorepo root (preferred):

```bash
pnpm dev:back
pnpm build:back
pnpm test:back
pnpm test:back:e2e
pnpm lint:back
pnpm db:setup
pnpm db:push
pnpm db:migrate
pnpm db:generate
pnpm db:studio
```

From `apps/backend`:

```bash
pnpm start:dev
pnpm build
pnpm openapi:generate
pnpm lint
pnpm test
pnpm test:e2e
pnpm db:push          # apply schema
pnpm db:migrate       # apply SQL migrations (incl. 0003 legacy cleanup)
pnpm db:studio
pnpm admin:hash-password "your-password"
```

E2E uses Testcontainers Postgres and `test/support/storage-e2e` for specs (see [`test/README.md`](./test/README.md)).

## Repository layout

```text
apps/backend/
├── .storage/               # Project spec.yaml (local, gitignored except .gitkeep)
├── bruno/                  # Manual API tests
├── docs/                   # Backend documentation
├── drizzle/                # SQL migrations
├── openapi/                # Generated Nest API OpenAPI
├── src/
│   ├── common/
│   ├── infrastructure/     # config, db, security, storage, spectral
│   └── modules/            # admin, auth, workspace, project
└── test/
```

Module pattern: `api/` (controllers, DTOs) · `domain/` (use cases, ports) · `spi/` (adapters).

## Documentation

| Doc | Topic |
|-----|--------|
| [docs/README.md](./docs/README.md) | Index |
| [docs/08-projects-and-spec.md](./docs/08-projects-and-spec.md) | Projects, `spec.yaml`, lint |
| [docs/03-api-auth-workspace.md](./docs/03-api-auth-workspace.md) | Auth and workspaces |
| [docs/04-data-and-drizzle.md](./docs/04-data-and-drizzle.md) | PostgreSQL schema |
| [docs/07-backend-roadmap.md](./docs/07-backend-roadmap.md) | Roadmap and gaps |
| [../../docs/tracking/backend/03-lint-spectral-design.md](../../docs/tracking/backend/03-lint-spectral-design.md) | Lint worker design |

## Contributing

1. Domain model + use case first.
2. Port in `domain/ports`, adapter in `spi/adapters`.
3. DTO mappers and API filter for errors.
4. Unit + e2e tests; update Bruno if routes change.
5. `pnpm lint`, `pnpm test`, `pnpm test:e2e` before PR.
