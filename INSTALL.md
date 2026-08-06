# Apiora Studio

pnpm workspace: Nest API, Angular app, Docusaurus docs, Storybook, design system, and OpenAPI tooling.

**Prerequisites:** Node.js 24+, pnpm 9, Docker (`package.json` `engines`).

All commands below run from the **repository root**.

## 1. Develop locally

```bash
pnpm install
cp apps/backend/.env.example apps/backend/.env
cp apps/backend/.env.secrets.example apps/backend/.env.secrets
pnpm --filter @apiora/backend admin:hash-password 'your-password'
# Paste the bcrypt hash into apps/backend/.env.secrets as ADMIN_PASSWORD_HASH
# Set ADMIN_EMAIL and JWT_SECRET (min. 32 chars)
pnpm db:setup
pnpm dev
```

| Service | URL |
|---------|-----|
| API | http://localhost:3000/v1 |
| Angular | http://localhost:4200 |

No default admin password is committed. Generate your own hash before the first login.

Run API alone: `pnpm dev:back`.

Run frontend alone: `pnpm dev:front` (builds workspace packages first via `predev:front`, then serves the app).

### Environment files

| Template | Local copy | Purpose |
|----------|------------|---------|
| `apps/backend/.env.example` | `apps/backend/.env` | App + Postgres (Docker Compose) |
| `apps/backend/.env.secrets.example` | `apps/backend/.env.secrets` | JWT, admin hash (Nest only) |

## 2. Frontend production image

`apps/frontend/Dockerfile` builds the Angular SPA (context = repository root) and serves it with nginx on port 8080.

```bash
docker build -f apps/frontend/Dockerfile -t apiora-frontend:local .
```

There is no backend Dockerfile in the repo yet.

## Documentation

| Section | Topic |
|---------|--------|
| [Guides](./docs/guides/) | Getting started, development, Bruno |
| [Architecture](./docs/architecture/) | Workspace layout, backend, security |
| [Product](./docs/product/) | Scope, roadmap, features |
| [Tracking](./docs/tracking/) | Backend V1 checklist |

Browse as a site: `pnpm docs:dev` → http://localhost:3001.

## Repository layout

```text
apps/
  backend/         Nest API, Postgres compose, Bruno, OpenAPI, e2e (@apiora/backend)
  frontend/        Angular app + production Dockerfile (@apiora/frontend)
  docs/            Docusaurus site over ./docs (@apiora/docs)
  storybook/       Design system catalog (@apiora/storybook)
packages/
  angular-ui/      Angular UI kit (@apiora/angular-ui)
  contracts/       Shared Zod API contracts (@apiora/contracts)
  design-tokens/   CSS / JSON / TS design tokens (@apiora/design-tokens)
  oas-diagnostics/ OpenAPI diagnostic types (@apiora/oas-diagnostics)
  oas-parser/      OpenAPI syntax & structure checks (@apiora/oas-parser)
  oas-spectral/    Spectral lint + ruleset resolution (@apiora/oas-spectral)
  studio-spec/     Studio OpenAPI model & journey forms (@apiora/studio-spec)
docs/              Product, architecture, guides, tracking (markdown source)
scripts/           Misc root scripts
```

## Useful commands

| Command | Action |
|---------|--------|
| `pnpm dev` | Full stack (API + frontend + package watches) |
| `pnpm dev:back` / `dev:front` | Nest watch / Angular serve (front builds packages first) |
| `pnpm db:setup` | Postgres (Docker Hub) + schema |
| `pnpm docker:up` / `docker:down` | Start / stop Postgres |
| `pnpm docker:logs` | Follow Postgres logs |
| `pnpm build` | Build all workspace packages (`dist/`) |
| `pnpm test:back` / `test:front` | Unit tests |
| `pnpm test:back:e2e` / `test:front:e2e` | E2E tests (backend needs Docker) |
| `pnpm test:openapi` / `test:ui` | OpenAPI packages / UI kit tests |
| `pnpm lint:back` / `lint:front` | ESLint |
| `pnpm storybook` | UI catalog (:6006) |
| `pnpm docs:dev` | Docs site (:3001) |
| `pnpm bruno:open` | Open Bruno collection (`apps/backend/bruno`) |

Full list: [Development workflow](./docs/guides/02-development.md).

## Troubleshooting `pnpm install`

If you are behind an HTTP proxy or npm mirror, configure pnpm locally (do not commit these URLs):

```bash
pnpm config set proxy "http://<corporate-proxy-host>:<port>"
pnpm config set https-proxy "http://<corporate-proxy-host>:<port>"
pnpm config set registry "https://<internal-registry>/api/npm/<repo>/"

pnpm install
```

Use `pnpm config set strict-ssl false` only as a last resort when TLS to the mirror fails.
