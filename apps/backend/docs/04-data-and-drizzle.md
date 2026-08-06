# Data And Drizzle

## Current Persistence Stack

The backend uses:

- PostgreSQL;
- `pg`;
- Drizzle ORM;
- `drizzle-kit` for schema generation, push, migration, and studio commands.

The database schema source lives in:

```text
src/infrastructure/database/schema.ts
```

The current implemented tables are `workspaces`, `projects`, and `project_lint_state`.

V1 uses file-backed `spec.yaml` per project (not in PostgreSQL). OpenAPI content is never stored in JSONB.

## Current Workspace Schema

```text
workspaces
├── id UUID primary key default random
├── name text unique not null
├── slug text unique not null
├── email text unique not null
├── password_hash text not null
├── status workspace_status not null default active
├── created_at timestamptz not null default now()
└── updated_at timestamptz not null default now()
```

`workspace_status` values:

- `active`
- `archived`

The current implementation is intentionally small. It supports the MVP authentication and admin workspace management flow.

## Drizzle Commands

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:push
pnpm db:studio
```

Local development can use `pnpm db:push` while the schema is still moving quickly. Shared environments should prefer generated migrations and a controlled migration step.

## Data Access Rules

Use cases never query PostgreSQL directly.

The expected flow is:

```text
use case -> domain port -> SPI adapter -> Drizzle -> PostgreSQL
```

The adapter maps rows back to domain models. Domain models must not expose Drizzle row types or database naming conventions.

## Current Domain Mapping

For workspaces, the API receives:

```json
{
  "name": "Retail Platform",
  "email": "retail-platform@example.com",
  "password": "workspace-password"
}
```

The use case:

1. derives the slug from `name`;
2. normalizes values where needed;
3. hashes the password;
4. checks uniqueness through the workspace port;
5. asks the adapter to persist the workspace.

The persisted entity stores `password_hash`, never the plain password.

## Current Project Schema (legacy)

- `projects`: identity, workspace ownership, `current_step` (UX resume pointer only).

See [09-projects-and-autosave.md](./09-projects-and-autosave.md) (obsolete) and [08-projects-and-spec.md](./08-projects-and-spec.md) (target).

## Target V1 Data Model

```mermaid
erDiagram
  WORKSPACES ||--o{ PROJECTS : contains
  PROJECTS ||--o| PROJECT_LINT_STATE : has
  RULESETS_GLOBAL ||--o{ RULESET_REVISIONS : has
  SHARED_COMPONENTS_GLOBAL ||--o{ SHARED_COMPONENT_REVISIONS : has
```

### `projects` (PostgreSQL)

Metadata only: `title`, `slug`, `spec_version`, `document_version`, `current_step` (UX), `active_ruleset_id`.

No contract « finished » status column. No step drafts table.

### Project OpenAPI content (filesystem)

One **mutable** file per project:

```text
w/{workspaceId}/projects/{projectId}/spec.yaml
```

Written on create and after Yjs persistence debounce. Read by export (`GET /spec`) and Spectral worker.

### `project_lint_state` (PostgreSQL)

Cache of last Spectral run: `diagnostics` JSONB, `has_errors`, `linted_at`, `ruleset_id`.

### Catalogues (immutable revisions)

Rulesets and shared components keep **immutable revision rows** + files under `catalog/...` (see [../../../docs/architecture/04-file-storage.md](../../../docs/architecture/04-file-storage.md)).

Project specs do **not** use per-save immutable revisions in V1.

### V2 (optional later)

- `users`, `workspace_memberships`;
- optional `project_spec_revisions` for audit/history;
- Git sync (out of scope V1).

## Storage Boundary

All user spec bytes and catalogue files go through `StoragePort`.

The domain must not depend on local disk vs S3 vs Azure Blob.

PostgreSQL stores metadata and lint cache. The adapter owns file bytes.

## PostgreSQL Conventions

Recommended conventions for new tables:

- UUID primary keys for exposed resources.
- `created_at` and `updated_at` timestamps with timezone.
- unique constraints for slugs and natural identifiers.
- composite uniqueness when a slug is scoped by workspace, for example `(workspace_id, slug)`.
- explicit check constraints for enums when not using PostgreSQL enum types.
- indexes on foreign keys and list filters.

## Tenant Isolation

Workspace-scoped data must always be accessed through the authenticated workspace context.

Do not trust a workspace id from a URL or request body unless it is checked against the JWT context or the route is admin-only.

Future workspace routes should prefer deriving the current workspace from `@WorkspaceId()` when possible.
