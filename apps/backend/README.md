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
| Import OpenAPI upload | Not yet |
| Global rulesets catalogue (admin) | Not yet |

Details: [`docs/08-projects-and-spec.md`](./docs/08-projects-and-spec.md).

## Quick start

**Prerequisites:** Node.js 24+, `pnpm`, Docker (PostgreSQL + e2e Testcontainers).

From the repository root, see [../../INSTALL.md](../../INSTALL.md).

Quick path:

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
# Complete POSTGRES_PASSWORD, JWT_SECRET, ADMIN_EMAIL, and ADMIN_PASSWORD_HASH
# Use the same Postgres password in DATABASE_URL inside apps/backend/.env
pnpm db:setup
pnpm dev:back
```

API base: `http://localhost:3000/v1`.

### Environment essentials

| Variable | Role |
|----------|------|
| `DATABASE_URL` / `POSTGRES_PASSWORD` | Matching PostgreSQL connection credentials for host-based development |
| `JWT_SECRET` | Workspace tokens (min. 32 chars, in `.env.secrets`) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` | Single admin in `.env.secrets` (`pnpm admin:hash-password`) |
| `APIORA_STORAGE_ROOT` | Root folder for project `spec.yaml` files (default `./.storage`) |

No default admin password is shipped. After copying `.env.secrets.example`, run `pnpm --filter @apiora/backend admin:hash-password 'your-password'` from the repository root and complete `POSTGRES_PASSWORD`, `ADMIN_PASSWORD_HASH`, `ADMIN_EMAIL`, and `JWT_SECRET`.

### File storage (project specs)

User OpenAPI contracts are **not** in PostgreSQL. Each project has one file:

```text
{APIORA_STORAGE_ROOT}/w/{workspaceId}/projects/{projectId}/spec.yaml
```

Example on disk after creating a project:

```text
apps/backend/.storage/w/<workspace-uuid>/projects/<project-uuid>/spec.yaml
```

- Folder `.storage/` is created automatically on first write.
- Content is **gitignored** (only `.storage/.gitkeep` is versioned).
- Change `APIORA_STORAGE_ROOT` in `.env` if you want another path (absolute or relative to `apps/backend/`).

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
