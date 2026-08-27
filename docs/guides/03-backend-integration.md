# Backend integration

## Location

The NestJS API lives in the monorepo:

```text
apps/backend/     package name: @apiora/backend
```

## Quick start

From monorepo root:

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

## Scripts (monorepo root)

| Script | Action |
|--------|--------|
| `pnpm dev:back` | `nest start --watch` |
| `pnpm build:back` | Production build |
| `pnpm test:back` | Unit tests |
| `pnpm lint:back` | ESLint |

Package-scoped commands:

```bash
pnpm --filter @apiora/backend db:migrate
pnpm --filter @apiora/backend test:e2e
pnpm --filter @apiora/backend admin:hash-password my-secret
```

## Environment

Working directory for `.env` and `APIORA_STORAGE_ROOT` is `apps/backend/`.

| Variable | Role |
|----------|------|
| `DATABASE_URL` | PostgreSQL |
| `JWT_SECRET` | Workspace tokens (min. 32 chars) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` | Admin login |
| `APIORA_STORAGE_ROOT` | Project `spec.yaml` files (default `./.storage`) |

## Frontend API base URL

HTTP routes use the **`/v1`** prefix only. Do **not** add `/api` to paths: production serves the API on host **`api.<domain>`** (for example `https://api.example.com/v1/projects`).

When `@apiora/frontend` exists, set `apiOrigin` + `apiPrefix: '/v1'` in `environment*.ts` and call the API with the full URL. No Angular dev proxy: configure **CORS** on Nest for the frontend origin (dev and prod).

Details: [Frontend application](../architecture/09-frontend-application.md#api-base-url-no-api-path-prefix-no-dev-proxy).

## Shared types

HTTP contracts live in **`@apiora/contracts`** (Zod schemas + inferred types). Both `apps/backend` and `apps/frontend` depend on it via `workspace:*`.

See [Shared Contracts](../guides/04-shared-contracts.md). Do not add a separate `packages/shared-types/` unless a future need is not covered by contracts.

## CI (outline)

```yaml
- run: npm install -g pnpm@11
- run: pnpm install --frozen-lockfile
- run: pnpm build:ui && pnpm test:ui
- run: pnpm build:back && pnpm test:back
```

## Further reading

- [Backend docs](../../apps/backend/README.md)
- [Architecture: backend stack](../architecture/03-backend-stack-and-modules.md)
- [Product: features and flows](../product/03-features-and-flows.md)
