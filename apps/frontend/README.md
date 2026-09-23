# @apiora/frontend

Official Angular application for the Apiora platform. Install the full stack from the root **[README](../../README.md)**.

## Documentation

- [Getting started](../../docs/guides/01-getting-started.md)
- [Development workflow](../../docs/guides/02-development.md)
- [Frontend application](../../docs/architecture/09-frontend-application.md)
- [Studio spec session](../../docs/architecture/11-studio-spec-session.md)

## Dependencies (workspace)

- `@apiora/angular-ui` (source via tsconfig paths in local dev)
- `@apiora/contracts`
- `@apiora/design-tokens`
- `@apiora/oas-diagnostics` / `@apiora/oas-parser` / `@apiora/oas-check` / `@apiora/oas-diff`
- `@apiora/studio-spec` (source via tsconfig paths in local dev)

The app compiles `@apiora/angular-ui` and `@apiora/studio-spec` from source via TypeScript paths (local DX). Production Docker builds still use package `dist/` output.

## Dev

Prerequisites from monorepo root: `pnpm db:setup` (Postgres + schema), then:

```bash
pnpm dev              # API + frontend + package watches
# or separately:
pnpm dev:back         # API on http://localhost:3000
pnpm dev:front        # builds packages, then app on http://localhost:4200
```

Set `CORS_ORIGINS=http://localhost:4200` in `apps/backend/.env`.

Component and page styles use **SCSS** (`.scss`). Global design tokens stay in `@apiora/design-tokens` (CSS via `node_modules/@apiora/design-tokens/index.css`).

## Build

```bash
pnpm build:front      # runs `pnpm build` first (package dist), then Angular build
```

## Tests

```bash
pnpm test:front
```

## Feature folder layout

Each route lives under `src/app/features/<feature>/` with a fixed role per folder:

| Folder | Purpose |
|--------|---------|
| `pages/` | Routed screens (`.page.ts`, template, styles) |
| `layout/` | Route or page shells (`router-outlet`, header, nav) |
| `components/` | Reusable UI blocks used inside pages |
| `services/` | HTTP and feature state |
| `utils/` | Pure helpers (formatting, parsing, small DTOs) |
| `config/` | Static data (step lists, dashboard cards) |
| `<feature>.routes.ts` | Lazy routes for the feature |

**Flat when there is only one item:** a single page or layout keeps files directly in `pages/` or `layout/` (for example `landing/pages/landing.page.ts`, `workspace/layout/workspace-shell.component.ts`). Use a subfolder when the feature has several pages or components (for example `projects/pages/projects-list/`, `admin/pages/admin-workspaces/`).

Example:

```
features/projects/
  pages/projects-list/
  pages/project-info/
  components/project-step-nav/
  components/swagger-preview/
  services/
  utils/
  config/
  projects.routes.ts
```

See also [Frontend application](../../docs/architecture/09-frontend-application.md).

## Admin sign-in

- Login: [http://localhost:4200/admin/login](http://localhost:4200/admin/login)
- Dashboard: [http://localhost:4200/admin](http://localhost:4200/admin)
- Workspaces: [http://localhost:4200/admin/workspaces](http://localhost:4200/admin/workspaces)
- API: `POST /v1/admin/auth/login` (credentials from `ADMIN_EMAIL` / `ADMIN_PASSWORD_HASH` in `apps/backend/.env`)
- Admin JWT is stored separately from workspace auth (`apiora.admin.token` vs `apiora.workspace.token`)
