# Bruno collection (Apiora API)

Manual tests for `http://localhost:3000/v1`.

## Location

Collection path:

```text
apps/backend/bruno/
```

**Bruno Desktop** can keep a stale absolute path after a folder move. Re-open the collection once.

### Bruno Desktop (macOS)

1. Start the API from monorepo root: `pnpm dev:back`
2. In Bruno: **Open Collection** (not Open Folder)
3. Choose this folder (canonical path, recommended):

   `apps/backend/bruno`

4. Select environment **local** (`environments/local.bru`)

Shortcut from monorepo root:

```bash
pnpm bruno:open
```

### Bruno VS Code / Cursor extension

1. Open the extension panel (Bruno icon)
2. **+** → **Open Collection**
3. Pick `apps/backend/bruno`
4. Do not open the monorepo root or `apps/backend` (parent folders are not collections)

### CLI (CI or terminal)

From this folder:

```bash
npx @usebruno/cli run admin/login.bru --env local
```

Requires `pnpm dev:back` running and DB up (`pnpm db:setup` from monorepo root).

## Environment

Edit [`environments/local.bru`](./environments/local.bru):

- `baseUrl`: `http://localhost:3000`
- After `auth/login`: `token` (workspace JWT)
- After `create-project`: `projectId`

## Recommended order

1. **admin** → `login`
2. **workspace** → `create-workspace`
3. **auth** → `login`
4. **project** → `create-project` → `get-project-spec` → `put-project-spec` → wait ~1s → `get-project-lint` → …

Full journey: [`../README.md`](../README.md#bruno-full-test-journey).
