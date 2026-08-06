<!-- markdownlint-disable MD060 -->

# PostgreSQL schema (V1)

## Index

- Core tables.
- Removed from V1.
- Global catalogs and lint.

## Entity-relationship view

```mermaid
erDiagram
  workspaces ||--o{ projects : contains
  projects ||--o| project_lint_state : has
  rulesets_global ||--o{ ruleset_revisions : has
  shared_components_global ||--o{ shared_component_revisions : has
  users ||--o{ workspace_memberships : V2
  workspaces ||--o{ workspace_memberships : V2
```

**Removed in retained V1**: `project_step_drafts`, `project_spec_revisions`, business status "published contract".

## `workspaces`

| Column | Type | Notes |
|--------|------|--------|
| `id` | UUID | PK |
| `name` | TEXT | NOT NULL |
| `slug` | TEXT | UNIQUE |
| `email` or `access_login` | TEXT | UNIQUE, team login |
| `password_hash` | TEXT | NOT NULL |
| `status` | ENUM | `active`, `archived` (workspace, not API contract) |
| `created_at`, `updated_at` | TIMESTAMPTZ | |

## Platform admin

### V1 (current)

**No `admin_users` table.** Admin is defined in `.env` (`ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`). See `apps/backend/docs/03-api-auth-workspace.md`.

### V2 (target)

**`admin_users`** table with bootstrap one-shot when empty. See [Roadmap](../product/02-roadmap.md).

## `projects`

| Column | Type | Notes |
|--------|------|--------|
| `id` | UUID | PK |
| `workspace_id` | UUID | FK, CASCADE |
| `title` | TEXT | NOT NULL |
| `slug` | TEXT | UNIQUE per `(workspace_id, slug)` |
| `description` | TEXT | optional |
| `project_type` | ENUM | `rest` (V1) |
| `spec_version` | TEXT | e.g. `3.0.3` |
| `document_version` | TEXT | e.g. `1.0.0` (OpenAPI info) |
| `current_step` | ENUM | **UX only**: `info`, `needs`, `paths`, `modeling`, `security`, `endpoints` |
| `active_ruleset_id` | UUID | nullable FK to global ruleset |
| `created_at`, `updated_at` | TIMESTAMPTZ | |

**Not in V1**: `status` (`draft` / `published`), `current_revision_id`, step-linked `draft_version`.

OpenAPI **content** is in **`spec.yaml` on disk**, not JSONB.

## `project_lint_state` (diagnostics cache)

| Column | Type | Notes |
|--------|------|--------|
| `project_id` | UUID | PK, FK → projects |
| `linted_at` | TIMESTAMPTZ | |
| `has_errors` | BOOLEAN | |
| `diagnostics` | JSONB | normalized Spectral list |
| `ruleset_id` | UUID | nullable |

Updated by the worker after each lint of `spec.yaml`.

## Global catalogs

**`rulesets_global`** + **`ruleset_revisions`**: immutable files, `storage_key`, hash.

**`shared_components_global`** + **`shared_component_revisions`**: same pattern.

## Reference DDL (projects excerpt)

```sql
CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT DEFAULT '',
  project_type TEXT NOT NULL DEFAULT 'rest',
  spec_version TEXT NOT NULL DEFAULT '3.0.3',
  document_version TEXT NOT NULL DEFAULT '1.0.0',
  current_step TEXT NOT NULL DEFAULT 'info',
  active_ruleset_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, slug)
);

CREATE TABLE project_lint_state (
  project_id UUID PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  linted_at TIMESTAMPTZ NOT NULL,
  has_errors BOOLEAN NOT NULL DEFAULT false,
  diagnostics JSONB NOT NULL DEFAULT '[]',
  ruleset_id UUID
);
```

## YAML read/write path

1. **Editing**: Yjs (not SQL).
2. **Persistence**: `StorageAdapter.write('w/.../spec.yaml')`.
3. **Export**: `StorageAdapter.read` → HTTP `format=yaml|json`.
4. **Lint**: worker reads the same file path.

## Migration from earlier API shapes

The backend removed `project_step_drafts` and contract `status` / `draft_version` columns (migration `0003`). Target documentation:

- no step drafts;
- no contract status in the API;
- storage + collaboration + `project_lint_state`.
