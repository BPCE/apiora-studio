# Apiora documentation

Product and technical documentation for this open-source workspace.

## Structure

| Folder | Audience | Content |
|--------|----------|---------|
| [product/](./product/) | Product owners, business, whole team | Scope, roadmap, features, non-technical journey |
| [architecture/](./architecture/) | Engineering, architecture, operations | Stack, monorepo, backend, storage, data, realtime, studio session, security, design system |
| [guides/](./guides/) | Day-to-day development | Install, workflow, Bruno, API integration |
| [tracking/backend/](./tracking/backend/) | Implementation progress | Backend V1 checklist, API inventory, lint design |

## Quick start

```bash
pnpm install
pnpm build:ui
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
# Complete POSTGRES_PASSWORD, JWT_SECRET, ADMIN_EMAIL, and ADMIN_PASSWORD_HASH
# Use the same Postgres password in DATABASE_URL inside apps/backend/.env
pnpm db:setup
pnpm dev
```

`pnpm dev` builds workspace packages once (`predev`), then watches **contracts**, **oas-diagnostics**, **oas-parser**, **oas-check**, **oas-diff**, **oas-spectral**, **studio-spec**, and **angular-ui**, plus the backend (`start:dev`) and frontend (`ng serve`). Prefer `pnpm dev` for day-to-day work.

Solo apps: `pnpm dev:back`, or `pnpm dev:front` (rebuilds packages first).

Root script reference: [Apiora Studio INSTALL (commands)](../INSTALL.md#useful-commands).

Details: [Getting Started](./guides/01-getting-started.md).

Browse the same content as a static site: `pnpm docs:dev` (port 3001). See [Docusaurus](./guides/08-docusaurus.md).

## Packages and applications

| Item | Path | npm package |
|------|------|-------------|
| Nest API | `apps/backend/` | `@apiora/backend` |
| Angular app | `apps/frontend/` | `@apiora/frontend` |
| Docs site (Docusaurus) | `apps/docs/` | `@apiora/docs` |
| Shared API contracts | `packages/contracts/` | `@apiora/contracts` |
| OpenAPI diagnostics | `packages/oas-diagnostics/` | `@apiora/oas-diagnostics` |
| OpenAPI parser | `packages/oas-parser/` | `@apiora/oas-parser` |
| OpenAPI check | `packages/oas-check/` | `@apiora/oas-check` |
| OpenAPI diff | `packages/oas-diff/` | `@apiora/oas-diff` |
| OpenAPI Spectral lint | `packages/oas-spectral/` | `@apiora/oas-spectral` |
| Studio spec model | `packages/studio-spec/` | `@apiora/studio-spec` |
| Design tokens | `packages/design-tokens/` | `@apiora/design-tokens` |
| Angular UI kit | `packages/angular-ui/` | `@apiora/angular-ui` |
| UI catalog (Storybook) | `apps/storybook/` | `@apiora/storybook` |

Backend implementation details: [Backend docs](../apps/backend/docs/README.md).

Implementation tracking (checkboxes, API inventory): [Backend tracking](./tracking/backend/).

## Package READMEs

- [@apiora/contracts](../packages/contracts/README.md)
- [@apiora/oas-diagnostics](../packages/oas-diagnostics/README.md)
- [@apiora/oas-parser](../packages/oas-parser/README.md)
- [@apiora/oas-check](../packages/oas-check/README.md)
- [@apiora/oas-diff](../packages/oas-diff/README.md)
- [@apiora/oas-spectral](../packages/oas-spectral/README.md)
- [@apiora/studio-spec](../packages/studio-spec/README.md)
- [OpenAPI tooling architecture](./architecture/10-openapi-tooling-packages.md)
- [@apiora/design-tokens](../packages/design-tokens/README.md)
- [@apiora/angular-ui](../packages/angular-ui/README.md)
- [@apiora/angular-ui conventions](../packages/angular-ui/CONVENTIONS.md)
