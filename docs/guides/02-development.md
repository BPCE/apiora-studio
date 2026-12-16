# Development workflow

Install first: root **[README](https://github.com/BPCE/apiora-studio/blob/main/README.md)**. Then:

```bash
pnpm db:setup   # once
pnpm dev
```

`pnpm dev` requires Node 24 and running PostgreSQL/SeaweedFS (`pnpm docker:db:up`). It builds packages and the linter, then starts Angular, NestJS and the primary Piscina consumer with the same environment and engine identity read from the built executable.

Backend `.env` and `.env.secrets` files supply local configuration; shell variables take precedence. A stale engine identity in these files is replaced for this session only. An explicitly exported incompatible `APIORA_LINTER_ENGINE_ID` stops startup: unset it and rerun `pnpm dev`. No env file is rewritten.

When linter sources, shared runtime packages, build configurations or the lockfile change, all dev processes stop. Separately rebuilt engine artifacts also trigger a stop. Run `pnpm dev` again to rebuild and restart them together. Engine packages do not run competing build watchers. Backend and frontend changes otherwise retain their existing watch behavior. Shutdown is bounded by the linter grace period plus one second; remaining descendants are terminated. Production startup is unchanged.

Jobs already created for another engine are deliberately not claimed. For a single affected project, save its unchanged YAML with the current ETag and a **new** `saveRequestId` through the existing `PUT /v1/projects/:id/spec` endpoint. This creates a new revision/request using the current engine and supersedes the pending request; do not edit job engine identities in SQL.

## Design system catalog (Storybook)

From the repository root:

```bash
pnpm storybook
```

Opens [http://localhost:6006](http://localhost:6006). Storybook compiles `@apiora/angular-ui` from source; you do not need `build:ui:watch` for catalog work.

Static build:

```bash
pnpm build:storybook
```

## UI unit tests

```bash
pnpm test:ui
```

Smoke tests for host CSS classes, workspace tabs, and input `ControlValueAccessor`. Tests assert class names and behavior; apps must still load `@apiora/design-tokens/index.css` for visual parity.

## Solo frontend

Local Angular resolves `@apiora/angular-ui` and `@apiora/studio-spec` from **source** via TypeScript paths. Other workspace packages (`contracts`, `oas-*`) still need a compiled `dist/` (hence `predev:front` / `prebuild:front`).

```bash
pnpm dev:front
```

`predev:front` runs `pnpm build`, then starts Angular. Equivalent manual flow:

```bash
pnpm build
pnpm --filter @apiora/frontend start
```

When iterating on the UI kit only (paths pick up source changes; `build:ui:watch` is optional for Storybook / consumers of `dist/`):

```bash
pnpm --filter @apiora/frontend start
```

## Solo API

```bash
pnpm dev:back
```

The frontend uses `environment.apiOrigin` (`http://localhost:3000` in local) plus `/v1` paths. Ensure Nest CORS allows `http://localhost:4200` (`CORS_ORIGINS` in `apps/backend/.env`). See [Frontend Application](../architecture/09-frontend-application.md#api-base-url-no-api-path-prefix-no-dev-proxy).

```bash
pnpm --filter @apiora/backend test:e2e   # requires Docker
```

## Working on design tokens

Edit `packages/design-tokens/src/`. No build step for CSS. Apps load styles via the package export:

```json
"styles": ["node_modules/@apiora/design-tokens/index.css"]
```

Restart the frontend or Storybook dev server after changing which styles are wired in `angular.json`.

## Working on the UI kit

```bash
pnpm build:ui
pnpm build:ui:watch
pnpm test:ui
```

## Working on OpenAPI packages

Under `pnpm dev`, `oas-parser`, `oas-check`, `oas-diff`, and `studio-spec` rebuild on change. Changes to `oas-diagnostics`, `oas-spectral`, `lint-storage`, or `lint-persistence` require a coordinated restart. For a focused loop:

```bash
pnpm --filter @apiora/oas-parser build:watch
pnpm --filter @apiora/studio-spec build:watch
```

## Working on the backend

```bash
pnpm --filter @apiora/backend lint
pnpm --filter @apiora/backend test
pnpm --filter @apiora/backend db:studio
```

The backend environment files live in `apps/backend/`. Root Docker scripts load both `.env` and `.env.secrets`; keep bcrypt hashes single-quoted in `.env.secrets` so Compose preserves their `$` characters.

## Node version

`engines.node` is `>=24 <25`. `.nvmrc` is `24`; run `nvm use` in this repository. The linter refuses any other major version.

## Troubleshooting

If `ng serve` cannot resolve `@apiora/contracts` or OpenAPI packages, run `pnpm build` (or `pnpm dev:front`) so those `dist/` folders exist. If watchers race and wipe types mid-rebuild, restart `pnpm dev` after a clean `pnpm build` (package `tsup` configs skip `clean` in watch mode).

| Issue | Fix |
|-------|-----|
| `tslib cannot be found` (UI build) | `pnpm install` at monorepo root |
| UI changes not visible in app | `pnpm build:ui` or watch |
| bcrypt runtime error | Ensure `allowBuilds.bcrypt` is `true` (`pnpm-workspace.yaml`) |
| API cannot connect to DB | Run `pnpm docker:db:up`; ensure `POSTGRES_PASSWORD` matches the password in `DATABASE_URL` |
| Docker Compose reports a missing variable | Complete every required value in `apps/backend/.env` and `.env.secrets` |
| Storybook looks unstyled | Ensure `@apiora/design-tokens/index.css` is in Storybook `angular.json` styles |

For install / proxy issues, see [INSTALL.md](https://github.com/BPCE/apiora-studio/blob/main/INSTALL.md#corporate-proxy). For corporate/self-signed Git TLS on ruleset clone (`GIT_SSL_NO_VERIFY`, git/libcurl only), see [INSTALL.md](https://github.com/BPCE/apiora-studio/blob/main/INSTALL.md#corporate-git-tls-ruleset-clone).
