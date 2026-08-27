# Packages and pnpm workspace

## pnpm workspace

`pnpm-workspace.yaml` includes:

```yaml
packages:
  - 'packages/*'
  - 'apps/*'
```

Every folder with a `package.json` under those globs is part of the workspace.

## Internal dependencies

Use the `workspace:` protocol in `package.json`:

```json
{
  "dependencies": {
    "@apiora/contracts": "workspace:*",
    "@apiora/design-tokens": "workspace:*",
    "@apiora/angular-ui": "workspace:*"
  }
}
```

`@apiora/contracts` holds the shared Zod API schemas consumed by both the backend and the frontend. See [@apiora/contracts](../../packages/contracts/README.md) and the [shared contracts guide](../guides/04-shared-contracts.md).

OpenAPI **check** and **lint** live in dedicated packages reusable by the backend, frontend, and a future VS Code extension. See [Openapi Tooling Packages](./10-openapi-tooling-packages.md).

After `pnpm install`, pnpm symlinks:

```text
apps/frontend/node_modules/@apiora/angular-ui
  → ../../../packages/angular-ui
```

No npm publish is required for local development.

## Adding a dependency to an app

From the monorepo root:

```bash
pnpm add @apiora/angular-ui --filter @apiora/frontend --workspace
```

Or edit `apps/frontend/package.json` manually and run `pnpm install`.

## Running commands in one package

```bash
pnpm --filter @apiora/angular-ui build
pnpm --filter @apiora/frontend start
pnpm -r run build
```

Root `package.json` scripts are shortcuts:

| Script | Action |
|--------|--------|
| `pnpm build` | Build all workspace packages |
| `pnpm build:ui` | Build UI kit |
| `pnpm test:ui` | UI unit tests |
| `pnpm dev` | Full stack + package watches |
| `pnpm dev:back` | Nest watch |
| `pnpm dev:front` | Build packages, then Angular serve |
| `pnpm storybook` | Storybook dev |

## Angular + pnpm hoisting

`pnpm-workspace.yaml` at the monorepo root hoists Angular packages so the app and `angular-ui` share one `@angular/core` tree:

```yaml
publicHoistPattern:
  - '*@angular*'
  - 'rxjs'
  - 'tslib'
```

Workspace packages are **injected** (`injectWorkspacePackages: true`) so Docker can use the standard `pnpm deploy` path for the backend image (no `--legacy`).

If you see "multiple instances of Angular" errors, avoid `npm link`; use `workspace:*` only.

## Building `@apiora/angular-ui`

Local frontend and Storybook compile UI from **source** via TypeScript paths (no `dist` rebuild required for day-to-day app work).

```bash
pnpm build:ui
pnpm build:ui:watch
```

`dist/` is still required for Docker / published consumers of the package.
## Global styles in apps

Load the full design contract via the package export (fonts + tokens + components):

```json
"styles": ["node_modules/@apiora/design-tokens/index.css"]
```

`index.css` imports `fonts.css`, `tokens.css`, and **`components.css`**.

## Creating a new package

Use `@apiora/contracts` as the reference for shared libraries consumed by backend and frontend (Zod schemas + inferred types). For OpenAPI/studio helpers, follow [Openapi Tooling Packages](./10-openapi-tooling-packages.md).

```bash
mkdir -p packages/my-package/src
pnpm --filter @apiora/my-package build
```

Add `workspace:*` in consuming apps, then `pnpm install`.

## Lockfile

Commit `pnpm-lock.yaml` at the monorepo root for reproducible CI and contributor installs.

## CI example

```yaml
- run: npm install -g pnpm@11
- run: pnpm install --frozen-lockfile
- run: pnpm build:ui && pnpm test:ui && pnpm build:back && pnpm test:back
```
